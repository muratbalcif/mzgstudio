import assert from "node:assert/strict";
import { test } from "node:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import worker from "../worker.ts";

const issuer = "https://admin-test.cloudflareaccess.com";
const audience = "admin-audience";
const endpoint = "https://admin.mzgstudio.com/assets/app.js";
const privateCookie = "private-cookie-value";
const privateEmail = "private@example.test";

test("admin Access diagnostics preserve authentication and keep sensitive data out of logs", async (t) => {
  const logs = [];
  t.mock.method(console, "warn", (event) => logs.push(event));
  t.mock.method(console, "info", (event) => logs.push(event));

  const keys = await generateKeyPair("RS256", { extractable: true });
  const wrongKeys = await generateKeyPair("RS256");
  const jwk = { ...await exportJWK(keys.publicKey), kid: "test", alg: "RS256" };
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(String(url), issuer + "/cdn-cgi/access/certs");
    return Response.json({ keys: [jwk] });
  });

  let assetCalls = 0;
  const env = {
    ADMIN_ACCESS_ISSUER: "  " + issuer + "  ",
    ADMIN_ACCESS_AUDIENCE: "\t" + audience + " ",
    ASSETS: { fetch: async () => { assetCalls++; return new Response("protected asset"); } },
  };
  const sign = (payload, { iss = issuer, aud = audience, exp = "2m", key = keys.privateKey } = {}) =>
    new SignJWT(payload).setProtectedHeader({ alg: "RS256", kid: "test" }).setSubject("private-subject")
      .setIssuer(iss).setAudience(aud).setExpirationTime(exp).sign(key);

  async function check(event, { config = {}, token, cookie, details = {}, granted = false } = {}) {
    const headers = new Headers();
    if (token) headers.set("Cf-Access-Jwt-Assertion", token);
    if (cookie) headers.set("Cookie", cookie);
    const response = await worker.fetch(new Request(endpoint, { headers }), { ...env, ...config });
    assert.equal(response.status, granted ? 200 : 403);
    assert.equal(await response.text(), granted ? "protected asset" : "Cloudflare Access is required");
    assert.deepEqual(logs.pop(), { event, hasAccessCookie: !!cookie?.includes("; CF_Authorization="), ...details });
    assert.equal(logs.length, 0);
  }

  await check("ISSUER_MISSING", { config: { ADMIN_ACCESS_ISSUER: "  " } });
  await check("ISSUER_INVALID", { config: { ADMIN_ACCESS_ISSUER: issuer + "/wrong" } });
  await check("AUDIENCE_MISSING", { config: { ADMIN_ACCESS_AUDIENCE: "" } });
  const cookie = "other=present; CF_Authorization=" + privateCookie;
  await check("JWT_HEADER_MISSING", { cookie });
  await check("JWT_HEADER_MISSING", { cookie: "other_CF_Authorization=" + privateCookie });
  await check("JWT_EMAIL_MISSING", { token: await sign({}) });

  for (const [claim, option, code] of [
    ["iss", { iss: "https://wrong.cloudflareaccess.com" }, "ERR_JWT_CLAIM_VALIDATION_FAILED"],
    ["aud", { aud: "wrong-audience" }, "ERR_JWT_CLAIM_VALIDATION_FAILED"],
    ["exp", { exp: 1 }, "ERR_JWT_EXPIRED"],
  ]) {
    await check("JWT_VERIFICATION_FAILED", {
      token: await sign({ email: privateEmail }, option), details: { errorCode: code, claim },
    });
  }
  await check("JWT_VERIFICATION_FAILED", {
    token: await sign({ email: privateEmail }, { key: wrongKeys.privateKey }),
    details: { errorCode: "ERR_JWS_SIGNATURE_VERIFICATION_FAILED" },
  });
  assert.equal(assetCalls, 0);
  assert.equal((await worker.fetch(new Request("https://preview.example.test/"), env)).status, 404);
  await check("ACCESS_GRANTED", { token: await sign({ email: privateEmail }), cookie, granted: true });
  assert.equal(assetCalls, 1);
});
