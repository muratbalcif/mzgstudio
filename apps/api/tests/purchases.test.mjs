import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { app } from "../src/index";
import { PurchaseVerificationService } from "../src/purchases/verification-service";
import { PurchaseGrantDispatcher } from "../src/purchases/grant-dispatcher";
import { hashToken } from "../src/purchases/crypto";
import { GooglePlayVerificationProvider } from "../src/purchases/providers/google-play";
import { AppleVerificationProvider } from "../src/purchases/providers/apple";
import { createHash, createPrivateKey, sign as nodeSign } from "node:crypto";

const appleDir = new URL("./fixtures/apple/", import.meta.url);
const derOf = (name) => Buffer.from(readFileSync(new URL(name, appleDir), "utf8").replace(/-----[^-]+-----|\s/g, ""), "base64");
const appleRootSha = createHash("sha256").update(derOf("root.pem")).digest("hex");
function appleJws(payload, chain = ["leaf.pem", "int.pem", "root.pem"]) {
  const b64 = (v) => Buffer.from(v).toString("base64url");
  const header = b64(JSON.stringify({ alg: "ES256", x5c: chain.map((n) => derOf(n).toString("base64")) }));
  const body = b64(JSON.stringify(payload));
  const key = createPrivateKey(readFileSync(new URL("leaf.pk8.pem", appleDir)));
  const signature = nodeSign("sha256", Buffer.from(`${header}.${body}`), { key, dsaEncoding: "ieee-p1363" });
  return `${header}.${body}.${signature.toString("base64url")}`;
}

const actorId = "f088da35-c26b-4834-966c-cd7af53ba045";
const issuer = "https://test-team.cloudflareaccess.com";
const audience = "test-api";
const admin = "https://admin.mzgstudio.com";
const web = "https://mzgstudio.com";
const site = "https://api.mzgstudio.com";
const firebaseProject = "reflex-rush-test";
const timestamp = "2026-12-01T00:00:00.000Z";
let sqlite, env, accessToken, firebaseToken, jwk, keys, firebaseKeys, firebaseJwk;

function binding() {
  function prepare(sql) {
    let params = [];
    const statement = sqlite.prepare(sql);
    const api = {
      bind(...values) { params = values; return api; },
      async run() {
        if (/^SELECT/i.test(sql)) return { success: true, results: statement.all(...params) };
        return { success: true, meta: statement.run(...params) };
      },
      async raw() { statement.setReturnArrays(true); return statement.all(...params); },
      async first() { return statement.get(...params) ?? null; },
      async all() { return { success: true, results: statement.all(...params) }; },
    };
    return api;
  }
  return {
    prepare,
    async batch(queries) {
      sqlite.exec("BEGIN");
      try {
        const result = [];
        for (const item of queries) result.push(await item.run());
        sqlite.exec("COMMIT");
        return result;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

async function signAccess() {
  return await new SignJWT({ email: "owner@example.test" })
    .setProtectedHeader({ alg: "RS256", kid: "key" })
    .setIssuer(issuer).setAudience(audience).setSubject("owner")
    .setExpirationTime("2h").sign(keys.privateKey);
}

async function signFirebase(uid = "player-1") {
  return await new SignJWT({ email: `${uid}@example.test`, user_id: uid, auth_time: Math.floor(Date.now() / 1000) })
    .setProtectedHeader({ alg: "RS256", kid: "fb" })
    .setIssuer(`https://securetoken.google.com/${firebaseProject}`)
    .setAudience(firebaseProject)
    .setSubject(uid)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(firebaseKeys.privateKey);
}

function mockProvider(overrides = {}) {
  return {
    platform: "android",
    async verify() {
      return {
        ok: true,
        externalTransactionId: "GPA.ORDER.1",
        orderId: "GPA.ORDER.1",
        quantity: 1,
        purchaseState: 0,
        pending: false,
        acknowledged: false,
        ...overrides.verify,
      };
    },
    async acknowledge() { return { ok: true, ...overrides.acknowledge }; },
    async consume() { return { ok: true, ...overrides.consume }; },
  };
}

beforeAll(async () => {
  keys = await generateKeyPair("RS256", { extractable: true });
  jwk = { ...await exportJWK(keys.publicKey), kid: "key", alg: "RS256" };
  firebaseKeys = await generateKeyPair("RS256", { extractable: true });
  firebaseJwk = { ...await exportJWK(firebaseKeys.publicKey), kid: "fb", alg: "RS256" };
  accessToken = await signAccess();
  firebaseToken = await signFirebase();
});

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../../../packages/database/migrations/0001_initial.sql", import.meta.url), "utf8"));
  sqlite.exec(readFileSync(new URL("../../../packages/database/migrations/0002_purchases.sql", import.meta.url), "utf8"));
  sqlite.prepare("INSERT INTO admin_users VALUES (?,?,?,?,?,?)").run(actorId, "owner@example.test", "OWNER", 1, timestamp, timestamp);
  sqlite.prepare("UPDATE purchase_applications SET grant_base_url=? WHERE id=?").run("https://reflex.example", "app_onesecond");
  const kv = new Map();
  env = {
    DB: binding(),
    APP_ENV: "production",
    API_HOST: "api.mzgstudio.com",
    ADMIN_ORIGIN: admin,
    WEB_ORIGIN: web,
    ACCESS_ISSUER: issuer,
    ACCESS_AUDIENCE: audience,
    RATE_LIMIT_SALT: "purchase-test-salt",
    PURCHASE_TOKEN_SECRET: "0123456789abcdef0123456789abcdef",
    PURCHASE_GRANT_SECRET: "grant-hmac-secret",
    FIREBASE_PROJECT_ID: firebaseProject,
    GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: "sa@test.iam.gserviceaccount.com", private_key: "dummy" }),
    GOOGLE_RTDN_PUSH_SECRET: "rtdn-secret",
    PUBLICATION_BUILD_TOKEN: "build-test-token",
    PUBLIC_CACHE: { get: (key) => kv.get(key), put: (key, value) => kv.set(key, JSON.parse(value)) },
  };
  vi.stubGlobal("fetch", vi.fn(async (url) => {
    const target = String(url);
    if (target.includes("/cdn-cgi/access/certs")) return Response.json({ keys: [jwk] });
    if (target.includes("securetoken") && target.includes("service_accounts")) return Response.json({ keys: [firebaseJwk] });
    if (target.includes("/internal/v1/purchases/grant")) return Response.json({ ok: true });
    return new Response(null, { status: 404 });
  }));
});

afterEach(() => { vi.unstubAllGlobals(); sqlite.close(); });

function playerRequest(path, { method = "GET", payload, token = firebaseToken } = {}) {
  return app.fetch(new Request(`${site}/api/v1/purchases/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(payload ? { "Content-Type": "application/json" } : {}),
    },
    body: payload ? JSON.stringify(payload) : undefined,
  }), env);
}

function adminRequest(path, { method = "GET", payload } = {}) {
  return app.fetch(new Request(`${site}/api/v1/admin/purchases/${path}`, {
    method,
    headers: {
      "Cf-Access-Jwt-Assertion": accessToken,
      Origin: admin,
      "X-MZG-Request": "1",
      ...(payload ? { "Content-Type": "application/json" } : {}),
    },
    body: payload ? JSON.stringify(payload) : undefined,
  }), env);
}

describe("purchase verification service", () => {
  it("verifies a Google purchase and enqueues a grant", async () => {
    const service = new PurchaseVerificationService(env, { android: mockProvider() });
    const result = await service.verify("player-1", {
      applicationId: "app_onesecond",
      platform: "android",
      productId: "onesecond_coins_500",
      purchaseToken: "token-success-1",
    });
    expect(result.status).toBe("VERIFIED");
    expect(result.productId).toBe("onesecond_coins_500");
    const outbox = sqlite.prepare("SELECT kind, status FROM purchase_outbox").all();
    expect(outbox).toEqual([{ kind: "GRANT", status: "PENDING" }]);
    const productGrant = JSON.parse(sqlite.prepare("SELECT payload FROM purchase_outbox").get().payload);
    expect(productGrant.coinAmount).toBe(500);
  });

  it("rejects rewards from client and uses registry coin amounts", async () => {
    const service = new PurchaseVerificationService(env, { android: mockProvider() });
    const result = await service.verify("player-1", {
      applicationId: "onesecond",
      platform: "android",
      productId: "onesecond_coins_10000",
      purchaseToken: "token-coins-10k",
    });
    expect(result.status).toBe("VERIFIED");
    const payload = JSON.parse(sqlite.prepare("SELECT payload FROM purchase_outbox").get().payload);
    expect(payload.coinAmount).toBe(10000);
  });

  it("handles pending purchases without granting", async () => {
    const service = new PurchaseVerificationService(env, {
      android: mockProvider({ verify: { pending: true, purchaseState: 2 } }),
    });
    const result = await service.verify("player-1", {
      applicationId: "app_onesecond",
      platform: "android",
      productId: "onesecond_remove_ads",
      purchaseToken: "token-pending",
    });
    expect(result.status).toBe("PENDING");
    expect(sqlite.prepare("SELECT count(*) n FROM purchase_outbox").get().n).toBe(0);
  });

  it("detects duplicate tokens and owner mismatch", async () => {
    const service = new PurchaseVerificationService(env, { android: mockProvider() });
    const first = await service.verify("player-1", {
      applicationId: "app_onesecond",
      platform: "android",
      productId: "onesecond_premium_themes",
      purchaseToken: "token-dup",
    });
    expect(first.status).toBe("VERIFIED");
    const replay = await service.verify("player-1", {
      applicationId: "app_onesecond",
      platform: "android",
      productId: "onesecond_premium_themes",
      purchaseToken: "token-dup",
    });
    expect(replay.status).toBe("ALREADY_PROCESSED");
    const stolen = await service.verify("player-2", {
      applicationId: "app_onesecond",
      platform: "android",
      productId: "onesecond_premium_themes",
      purchaseToken: "token-dup",
    });
    expect(stolen).toMatchObject({ status: "REJECTED", code: "PURCHASE_OWNER_MISMATCH" });
  });

  it("rejects invalid products and apple purchases fail-closed", async () => {
    const service = new PurchaseVerificationService(env, { android: mockProvider() });
    const invalid = await service.verify("player-1", {
      applicationId: "app_onesecond",
      platform: "android",
      productId: "unknown_sku",
      purchaseToken: "token-x",
    });
    expect(invalid).toMatchObject({ status: "REJECTED", code: "INVALID_PRODUCT" });

    const apple = await service.verify("player-1", {
      applicationId: "app_onesecond",
      platform: "ios",
      productId: "onesecond_remove_ads",
      purchaseToken: "ios-token",
    });
    expect(apple).toMatchObject({ status: "REJECTED", code: "APPLE_SIGNATURE_INVALID" });
  });

  it("lets a full-length StoreKit 2 transaction reach the Apple check", async () => {
    const send = (length) => playerRequest("verify", { method: "POST", payload: {
      applicationId: "app_onesecond", platform: "ios", productId: "onesecond_remove_ads", purchaseToken: "a".repeat(length),
    } });
    const real = await send(6000);
    expect(real.status).toBe(400);
    expect(await real.json()).toMatchObject({ error: "APPLE_SIGNATURE_INVALID" });
    expect((await send(20_000)).status).toBe(422);
  });

  it("verifies StoreKit 2 signed transactions against the pinned Apple root", async () => {
    const apple = new AppleVerificationProvider(appleRootSha);
    const input = { packageName: "com.mzglabs.reflexrush", productId: "onesecond_remove_ads", productType: "NON_CONSUMABLE" };
    const payload = { bundleId: "com.mzglabs.reflexrush", productId: "onesecond_remove_ads", transactionId: "2000001", originalTransactionId: "2000001", quantity: 1, environment: "Sandbox" };
    expect(await apple.verify({ ...input, purchaseToken: appleJws(payload) })).toMatchObject({ ok: true, externalTransactionId: "2000001" });
    expect(await apple.verify({ ...input, purchaseToken: appleJws({ ...payload, bundleId: "com.other" }) })).toMatchObject({ ok: false, code: "PACKAGE_MISMATCH" });
    expect(await apple.verify({ ...input, purchaseToken: appleJws({ ...payload, productId: "x" }) })).toMatchObject({ ok: false, code: "PRODUCT_MISMATCH" });
    expect(await apple.verify({ ...input, purchaseToken: appleJws({ ...payload, revocationDate: 1 }) })).toMatchObject({ ok: false, code: "PURCHASE_REVOKED" });
    // Same chain, but the real Apple root is pinned: a self-made chain must never verify.
    expect(await new AppleVerificationProvider().verify({ ...input, purchaseToken: appleJws(payload) })).toMatchObject({ ok: false, code: "APPLE_SIGNATURE_INVALID" });
    const [h, b, sig] = appleJws(payload).split(".");
    const forged = Buffer.from(JSON.stringify({ ...payload, productId: "onesecond_remove_ads", quantity: 99 })).toString("base64url");
    expect(await apple.verify({ ...input, purchaseToken: `${h}.${forged}.${sig}` })).toMatchObject({ ok: false, code: "APPLE_SIGNATURE_INVALID" });
    expect(await apple.verify({ ...input, purchaseToken: appleJws(payload, ["leaf.pem", "root.pem", "root.pem"]) })).toMatchObject({ ok: false, code: "APPLE_SIGNATURE_INVALID" });
  });

  it("a re-signed StoreKit transaction replays the stored purchase instead of granting twice", async () => {
    const service = new PurchaseVerificationService(env, { android: mockProvider(), ios: new AppleVerificationProvider(appleRootSha) });
    const bundleId = sqlite.prepare("SELECT ios_bundle_id b FROM purchase_applications WHERE id='app_onesecond'").get().b;
    const payload = { bundleId, productId: "onesecond_remove_ads", transactionId: "2000002", quantity: 1 };
    const request = { applicationId: "app_onesecond", platform: "ios", productId: "onesecond_remove_ads" };
    const first = await service.verify("player-1", { ...request, purchaseToken: appleJws({ ...payload, signedDate: 1 }) });
    const again = await service.verify("player-1", { ...request, purchaseToken: appleJws({ ...payload, signedDate: 2 }) });
    expect(first).toMatchObject({ status: "VERIFIED" });
    expect(again).toMatchObject({ status: "ALREADY_PROCESSED", transactionId: first.transactionId });
    expect(sqlite.prepare("SELECT COUNT(*) n FROM purchase_transactions WHERE external_transaction_id='2000002'").get().n).toBe(1);
  });

  it("rejects wrong package through provider failure", async () => {
    const service = new PurchaseVerificationService(env, {
      android: {
        platform: "android",
        async verify() { return { ok: false, code: "PURCHASE_NOT_FOUND", message: "not found" }; },
        async acknowledge() { return { ok: false }; },
        async consume() { return { ok: false }; },
      },
    });
    const result = await service.verify("player-1", {
      applicationId: "app_onesecond",
      platform: "android",
      productId: "onesecond_remove_ads",
      purchaseToken: "token-wrong-pkg",
    });
    expect(result).toMatchObject({ status: "REJECTED", code: "PURCHASE_NOT_FOUND" });
  });

  it("marks refunds and blocks replay", async () => {
    const service = new PurchaseVerificationService(env, { android: mockProvider() });
    const verified = await service.verify("player-1", {
      applicationId: "app_onesecond",
      platform: "android",
      productId: "onesecond_supporter_pack",
      purchaseToken: "token-refund",
    });
    await service.markRefunded(verified.transactionId, "TEST_REFUND");
    const again = await service.verify("player-1", {
      applicationId: "app_onesecond",
      platform: "android",
      productId: "onesecond_supporter_pack",
      purchaseToken: "token-refund",
    });
    expect(again).toMatchObject({ status: "REJECTED", code: "PURCHASE_REVOKED" });
  });

  it("retries grants after timeout without double-granting store consume before success", async () => {
    let grantCalls = 0;
    globalThis.fetch.mockImplementation(async (url) => {
      const target = String(url);
      if (target.includes("securetoken") && target.includes("service_accounts")) return Response.json({ keys: [firebaseJwk] });
      if (target.includes("/cdn-cgi/access/certs")) return Response.json({ keys: [jwk] });
      if (target.includes("/internal/v1/purchases/grant")) {
        grantCalls += 1;
        if (grantCalls === 1) return new Response(null, { status: 504 });
        return Response.json({ ok: true });
      }
      return new Response(null, { status: 404 });
    });

    let consumeCalls = 0;
    const provider = {
      platform: "android",
      async verify() {
        return { ok: true, externalTransactionId: "GPA.RETRY", orderId: "GPA.RETRY", quantity: 1, purchaseState: 0, pending: false, acknowledged: false };
      },
      async acknowledge() { return { ok: true }; },
      async consume() { consumeCalls += 1; return { ok: true }; },
    };
    const service = new PurchaseVerificationService(env, { android: provider });
    const verified = await service.verify("player-1", {
      applicationId: "app_onesecond",
      platform: "android",
      productId: "onesecond_coins_1500",
      purchaseToken: "token-retry-grant",
    });
    const dispatcher = new PurchaseGrantDispatcher(env, fetch, { android: provider });
    const first = await dispatcher.processReady(10);
    expect(first.failed).toBeGreaterThan(0);
    expect(consumeCalls).toBe(0);
    expect(sqlite.prepare("SELECT grant_status FROM purchase_transactions WHERE id=?").get(verified.transactionId).grant_status).toBe("RETRYING");

    sqlite.prepare("UPDATE purchase_outbox SET available_at=?, status='FAILED' WHERE transaction_id=?").run(new Date(0).toISOString(), verified.transactionId);
    const second = await dispatcher.processReady(10);
    expect(second.succeeded).toBeGreaterThan(0);
    expect(sqlite.prepare("SELECT grant_status FROM purchase_transactions WHERE id=?").get(verified.transactionId).grant_status).toBe("GRANTED");

    sqlite.prepare("UPDATE purchase_outbox SET available_at=? WHERE kind='CONSUME'").run(new Date(0).toISOString());
    await dispatcher.processReady(10);
    expect(consumeCalls).toBe(1);
  });

  it("handles concurrent verification attempts for the same token", async () => {
    const service = new PurchaseVerificationService(env, { android: mockProvider() });
    const input = {
      applicationId: "app_onesecond",
      platform: "android",
      productId: "onesecond_premium_cosmetics",
      purchaseToken: "token-concurrent",
    };
    const [a, b] = await Promise.all([service.verify("player-1", input), service.verify("player-1", input)]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual(["ALREADY_PROCESSED", "VERIFIED"]);
    expect(sqlite.prepare("SELECT count(*) n FROM purchase_transactions").get().n).toBe(1);
  });
});

describe("Play Billing lifecycle", () => {
  async function verifyAndDispatch(provider, token) {
    const service = new PurchaseVerificationService(env, { android: provider });
    const result = await service.verify("player-1", { applicationId: "app_onesecond", platform: "android", productId: "onesecond_coins_500", purchaseToken: token });
    const dispatcher = new PurchaseGrantDispatcher(env, fetch, { android: provider });
    await dispatcher.processReady(10);
    await dispatcher.processReady(10);
    return { service, dispatcher, result };
  }

  it("lets the same SC pack be bought repeatedly, granting and consuming each token once", async () => {
    let order = 0;
    const consumed = [];
    const provider = mockProvider();
    provider.verify = async () => { order += 1; return { ok: true, externalTransactionId: `GPA.REPEAT.${order}`, orderId: `GPA.REPEAT.${order}`, quantity: 1, purchaseState: 0, pending: false, acknowledged: false }; };
    provider.consume = async ({ purchaseToken }) => { consumed.push(purchaseToken); return { ok: true }; };
    provider.acknowledge = async () => { throw new Error("SC packs must be consumed, not acknowledged"); };
    const first = await verifyAndDispatch(provider, "token-repeat-1");
    const second = await verifyAndDispatch(provider, "token-repeat-2");
    expect(first.result.transactionId).not.toBe(second.result.transactionId);
    expect(consumed).toEqual(["token-repeat-1", "token-repeat-2"]);
    const grants = globalThis.fetch.mock.calls.filter(([url]) => String(url).includes("/internal/v1/purchases/grant"));
    expect(grants).toHaveLength(2);
    expect(sqlite.prepare("SELECT COUNT(*) n FROM purchase_transactions WHERE acknowledgement_status='CONSUMED'").get().n).toBe(2);
  });

  it("acknowledges permanent products instead of consuming them", async () => {
    let acks = 0;
    const provider = mockProvider();
    provider.acknowledge = async () => { acks += 1; return { ok: true }; };
    provider.consume = async () => { throw new Error("premium products must never be consumed"); };
    const service = new PurchaseVerificationService(env, { android: provider });
    const result = await service.verify("player-1", { applicationId: "app_onesecond", platform: "android", productId: "onesecond_remove_ads", purchaseToken: "token-premium" });
    const dispatcher = new PurchaseGrantDispatcher(env, fetch, { android: provider });
    await dispatcher.processReady(10);
    await dispatcher.processReady(10);
    expect(acks).toBe(1);
    expect(sqlite.prepare("SELECT acknowledgement_status s FROM purchase_transactions WHERE id=?").get(result.transactionId).s).toBe("ACKNOWLEDGED");
  });

  it("recovers a granted but unconsumed purchase when the client re-verifies it (ITEM_ALREADY_OWNED)", async () => {
    let consumeOk = false;
    let consumeCalls = 0;
    const provider = mockProvider();
    provider.consume = async () => { consumeCalls += 1; return consumeOk ? { ok: true } : { ok: false, code: "CONSUME_503" }; };
    const { service, dispatcher, result } = await verifyAndDispatch(provider, "token-owned");
    expect(sqlite.prepare("SELECT grant_status g, acknowledgement_status a FROM purchase_transactions WHERE id=?").get(result.transactionId)).toEqual({ g: "GRANTED", a: "FAILED" });
    consumeOk = true;
    const replay = await service.verify("player-1", { applicationId: "app_onesecond", platform: "android", productId: "onesecond_coins_500", purchaseToken: "token-owned" });
    expect(replay.status).toBe("ALREADY_PROCESSED");
    await dispatcher.processReady(10);
    expect(sqlite.prepare("SELECT acknowledgement_status a FROM purchase_transactions WHERE id=?").get(result.transactionId).a).toBe("CONSUMED");
    const grants = globalThis.fetch.mock.calls.filter(([url]) => String(url).includes("/internal/v1/purchases/grant"));
    expect(grants).toHaveLength(1);
    expect(consumeCalls).toBe(2);
  });

  it("treats a consume 400 as success only when Play reports the purchase consumed", async () => {
    let consumptionState = 0;
    const play = vi.fn(async (url, init) => {
      const target = String(url);
      if (target.includes("oauth2")) return Response.json({ access_token: "t", expires_in: 3600 });
      if (target.endsWith(":consume")) return new Response(null, { status: 400 });
      if (!init?.method) return Response.json({ purchaseState: 0, consumptionState, acknowledgementState: 1 });
      return new Response(null, { status: 404 });
    });
    const google = new GooglePlayVerificationProvider(env, play);
    google.token = async () => "t";
    const input = { packageName: "com.mzglabs.reflexrush", productId: "onesecond_coins_500", purchaseToken: "tok" };
    expect(await google.consume(input)).toEqual({ ok: false, code: "CONSUME_400" });
    consumptionState = 1;
    expect(await google.consume(input)).toEqual({ ok: true });
  });
});

describe("purchase HTTP routes", () => {
  it("requires Firebase auth and never trusts client playerId", async () => {
    expect((await playerRequest("verify", {
      method: "POST",
      payload: { applicationId: "app_onesecond", platform: "android", productId: "onesecond_remove_ads", purchaseToken: "token-min", playerId: "hacker" },
      token: "bad",
    })).status).toBe(401);

    // Route uses real Google provider; without a usable SA private key verification fails closed.
    const response = await playerRequest("verify", {
      method: "POST",
      payload: { applicationId: "app_onesecond", platform: "android", productId: "onesecond_remove_ads", purchaseToken: "live-token-1" },
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toBeTruthy();
    expect(body.error).not.toBe("UNAUTHORIZED");
  });

  it("exposes admin purchase lists and retry without manual SC grant endpoints", async () => {
    const list = await adminRequest("transactions");
    expect(list.status).toBe(200);
    const products = await adminRequest("products?applicationId=app_onesecond");
    expect(products.status).toBe(200);
    const body = await products.json();
    expect(body.items.some((p) => p.product_id === "onesecond_coins_500" && p.coin_amount === 500)).toBe(true);
    expect((await adminRequest("grants/manual", { method: "POST", payload: { coins: 500 } })).status).toBe(404);
  });

  it("authenticates Google RTDN webhooks and dedupes", async () => {
    const hash = await hashToken("rtdn-token", env.RATE_LIMIT_SALT);
    sqlite.prepare(`INSERT INTO purchase_transactions(
      id, application_id, platform, product_id, external_transaction_id, purchase_token_hash,
      purchase_token_encrypted, player_id, quantity, verification_status, grant_status,
      acknowledgement_status, order_id, purchase_state, verified_at, granted_at, acknowledged_at,
      refunded_at, last_error, created_at, updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "tx-rtdn-1", "app_onesecond", "android", "onesecond_remove_ads", "GPA.1", hash,
      null, "player-1", 1, "VERIFIED", "GRANTED", "ACKNOWLEDGED", "GPA.1", 0, timestamp, timestamp, timestamp,
      null, null, timestamp, timestamp,
    );
    const payload = {
      message: {
        messageId: "msg-1",
        data: Buffer.from(JSON.stringify({
          packageName: "com.mzglabs.onesecond",
          voidedPurchaseNotification: { purchaseToken: "rtdn-token", orderId: "GPA.1" },
        })).toString("base64"),
      },
    };
    const unauthorized = await app.fetch(new Request(`${site}/api/v1/purchases/webhooks/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }), env);
    expect(unauthorized.status).toBe(401);

    const ok = await app.fetch(new Request(`${site}/api/v1/purchases/webhooks/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer rtdn-secret" },
      body: JSON.stringify(payload),
    }), env);
    expect(ok.status).toBe(200);
    expect(sqlite.prepare("SELECT verification_status FROM purchase_transactions WHERE id='tx-rtdn-1'").get().verification_status).toBe("REFUNDED");

    const dup = await app.fetch(new Request(`${site}/api/v1/purchases/webhooks/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer rtdn-secret" },
      body: JSON.stringify(payload),
    }), env);
    expect(dup.status).toBe(200);
    expect((await dup.json()).reason).toBe("DUPLICATE");
  });
});
