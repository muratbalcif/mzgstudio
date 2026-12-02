import { createRemoteJWKSet, errors, jwtVerify } from "jose";

type Env = {
  ASSETS: { fetch(request: Request): Promise<Response> };
  ADMIN_ACCESS_ISSUER?: string;
  ADMIN_ACCESS_AUDIENCE?: string;
};

type Failure =
  | "ISSUER_MISSING"
  | "ISSUER_INVALID"
  | "AUDIENCE_MISSING"
  | "JWT_HEADER_MISSING"
  | "JWT_VERIFICATION_FAILED"
  | "JWT_EMAIL_MISSING";

const jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
const issuerPattern = /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/;
const safeErrorCodes = new Set([
  "ERR_JOSE_GENERIC", "ERR_JOSE_ALG_NOT_ALLOWED", "ERR_JOSE_NOT_SUPPORTED",
  "ERR_JWT_CLAIM_VALIDATION_FAILED", "ERR_JWT_EXPIRED", "ERR_JWT_INVALID",
  "ERR_JWS_INVALID", "ERR_JWS_SIGNATURE_VERIFICATION_FAILED", "ERR_JWK_INVALID",
  "ERR_JWKS_INVALID", "ERR_JWKS_NO_MATCHING_KEY", "ERR_JWKS_MULTIPLE_MATCHING_KEYS", "ERR_JWKS_TIMEOUT",
]);

function verificationDetails(error: unknown) {
  if (!(error instanceof errors.JOSEError)) return {};
  const errorCode = safeErrorCodes.has(error.code) ? error.code : "ERR_JOSE_GENERIC";
  if (error instanceof errors.JWTClaimValidationFailed || error instanceof errors.JWTExpired) {
    const { claim } = error;
    if (claim === "iss" || claim === "aud" || claim === "exp") return { errorCode, claim };
  }
  return { errorCode };
}

export default {
  async fetch(request: Request, env: Env) {
    if (new URL(request.url).hostname !== "admin.mzgstudio.com") {
      return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    }

    const hasAccessCookie = /(?:^|;)[ \t]*CF_Authorization=/.test(request.headers.get("Cookie") ?? "");
    function deny(event: Failure, details = {}) {
      console.warn({ event, hasAccessCookie, ...details });
      return new Response("Cloudflare Access is required", {
        status: 403,
        headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
      });
    }

    const issuer = env.ADMIN_ACCESS_ISSUER?.trim();
    if (!issuer) return deny("ISSUER_MISSING");
    if (!issuerPattern.test(issuer)) return deny("ISSUER_INVALID");

    const audience = env.ADMIN_ACCESS_AUDIENCE?.trim();
    if (!audience) return deny("AUDIENCE_MISSING");

    const token = request.headers.get("Cf-Access-Jwt-Assertion");
    if (!token) return deny("JWT_HEADER_MISSING");

    let email: unknown;
    try {
      const keys = jwks.get(issuer) ?? createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
      jwks.set(issuer, keys);
      const { payload } = await jwtVerify(token, keys, {
        issuer, audience, algorithms: ["RS256"], requiredClaims: ["exp", "sub"],
      });
      email = payload.email;
    } catch (error) {
      return deny("JWT_VERIFICATION_FAILED", verificationDetails(error));
    }

    if (typeof email !== "string" || !email.trim()) return deny("JWT_EMAIL_MISSING");
    console.info({ event: "ACCESS_GRANTED", hasAccessCookie });
    return env.ASSETS.fetch(request);
  },
};
