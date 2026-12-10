import { expect, it, vi } from "vitest";
import { createHmac, createHash, randomUUID } from "node:crypto";
import { operations } from "@mzg/shared/reflex-rush";
import { forwardReflexRush, matchOperation } from "../src/reflex-rush/gateway";

const actor = randomUUID();
const id = randomUUID();
const secret = "os43b-worker-fixture-secret-0123456789";
const makeEnv = role => ({
  REFLEX_RUSH_ADMIN_ORIGIN: "https://game.test",
  REFLEX_RUSH_ADMIN_KEY_ID: "os43b-test-key",
  REFLEX_RUSH_ADMIN_SECRET: secret,
  REFLEX_RUSH_ADMIN_ROLE_BINDINGS: JSON.stringify({ [actor]: role }),
});
const post = (path, key = "studio-grant-01", raw = '{ "reason": "İade", "amount": 25, "kind": "GRANT" }') =>
  new Request("https://studio.test/api/v1/admin/applications/reflex-rush" + path, {
    method: "POST", headers: {
      "Content-Type": "application/json", "Idempotency-Key": key, "X-Admin-Role": "SUPER_ADMIN",
      "X-Admin-Actor": "forged-actor", "Cf-Access-Jwt-Assertion": "fixture-access-token",
    }, body: raw,
  });

it("matches all 104 exact method and path contracts and rejects other routes", () => {
  expect(operations).toHaveLength(104);
  for (const op of operations) {
    const path = op.path.replace("{id}", id).replace("{domain}", "ads").replace("{section}", "wallet").replace("{version}", "3").replace("{type}", "RUN").replace("{entityId}", id);
    expect(matchOperation(op.method, path)).toEqual(op);
  }
  for (const [method, path] of [["DELETE", "/players"], ["GET", "/players/abc%2fdef"], ["GET", "/players/"], ["POST", "/duels"], ["GET", "/config/unknown"],
    ["GET", `/moderation/reports/${id}/evidence/PLAYER/${id}`], ["GET", `/moderation/reports/${id}/evidence/RUN/invalid`],
    ["GET", "/support/tickets/not-a-uuid"], ["GET", "/support/attachments/../x"], ["DELETE", `/support/tickets/${id}`]]) {
    expect(matchOperation(method, path)).toBeUndefined();
  }
});

it("signs the outgoing query and exact UTF-8 bytes and preserves mutation keys across attempts", async () => {
  const path = `/players/${id}/wallet-adjustments`;
  const query = "?q=a%20b&q=a+b&literal=%2f&empty=";
  const raw = '{ "reason": "İade", "amount": 25, "kind": "GRANT" }';
  const nonces = new Set();
  const upstream = vi.fn(async (url, init) => {
    const headers = init.headers;
    const nonce = headers.get("x-admin-nonce");
    const time = headers.get("x-admin-timestamp");
    const body = Buffer.from(init.body);
    const target = "/api/v1/admin" + path + query;
    expect(url.href).toBe("https://game.test" + target);
    expect(body.toString()).toBe(raw);
    const digest = createHash("sha256").update(body).digest("hex");
    const canonical = ["RRADMIN1", time, nonce, "POST", target, digest, actor, "PLAYER_SUPPORT"].join("\n");
    expect(headers.get("x-admin-signature")).toBe(createHmac("sha256", secret).update(canonical).digest("hex"));
    expect(headers.get("idempotency-key")).toBe("studio-grant-01");
    expect(headers.get("x-admin-actor")).toBe(actor);
    expect(headers.get("x-admin-role")).toBe("PLAYER_SUPPORT");
    expect(headers.has("Cf-Access-Jwt-Assertion")).toBe(false);
    expect(Math.abs(Date.now() / 1000 - Number(time))).toBeLessThan(5);
    expect(nonces.has(nonce)).toBe(false);
    nonces.add(nonce);
    return Response.json({balance: 25}, {headers: nonces.size > 1 ? {"Idempotent-Replay": "true"} : {}});
  });
  const env = makeEnv("PLAYER_SUPPORT");
  expect((await forwardReflexRush(post(path + query), env, actor, path, upstream)).status).toBe(200);
  const retry = await forwardReflexRush(post(path + query), env, actor, path, upstream);
  expect(retry.headers.get("Idempotent-Replay")).toBe("true");
  expect(upstream).toHaveBeenCalledTimes(2);
});

it("fails closed for missing grants, insufficient RBAC, unsafe writes and missing keys", async () => {
  const upstream = vi.fn();
  const path = `/players/${id}/wallet-adjustments`;
  expect((await forwardReflexRush(post(path), makeEnv("ANALYTICS_VIEWER"), actor, path, upstream)).status).toBe(403);
  expect((await forwardReflexRush(post(path), makeEnv("SUPER_ADMIN"), randomUUID(), path, upstream)).status).toBe(403);
  const flags = "/config/flags/drafts";
  expect((await forwardReflexRush(post(flags), makeEnv("GAME_ADMIN"), actor, flags, upstream)).status).toBe(403);
  expect((await forwardReflexRush(post(path, "short"), makeEnv("PLAYER_SUPPORT"), actor, path, upstream)).status).toBe(400);
  expect(upstream).not.toHaveBeenCalled();
});

it("bounds upstream time and strips credentials, unsafe redirects and internal error bodies", async () => {
  const request = new Request("https://studio.test/health", {headers: {"Cf-Access-Jwt-Assertion": "fixture-access-token"}});
  const env = makeEnv("SUPER_ADMIN");
  const forward = upstream => forwardReflexRush(request, env, actor, "/health", upstream, 10);
  const result = await forward(async (_url, {headers}) => Response.json({
    db: "ok", token: "anything", secret, nested: ["prefix " + headers.get("X-Admin-Signature"), "fixture-access-token"],
  }, {headers: {"Set-Cookie": "upstream=ignored"}}));
  expect(await result.json()).toEqual({db:"ok", nested:["[redacted]", "[redacted]"]});
  expect(result.headers.has("Set-Cookie")).toBe(false);
  expect(result.headers.get("Cache-Control")).toBe("private, no-store");

  const failure = await forward(async () => Response.json({
    error: {code: "ADMIN_REPLAY", message: secret},
  }, {status: 401}));
  expect(failure.status).toBe(401);
  expect(await failure.json()).toEqual({error: {code: "ADMIN_REPLAY"}});
  expect((await forward(async () => Response.redirect("https://other.test"))).status).toBe(502);
  expect((await forward(async () => new Response("<html>error</html>"))).status).toBe(502);
  expect((await forward(async () => { throw new Error(secret); })).status).toBe(502);
  const slow = await forward(async (_url, {signal}) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(new Error(secret)));
  }));
  expect(slow.status).toBe(504);
  expect(await slow.json()).toEqual({error: {code: "RR_UPSTREAM_TIMEOUT"}});
});
