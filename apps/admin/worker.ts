import { createRemoteJWKSet, jwtVerify } from "jose";

type Env = {
  ASSETS: { fetch(request: Request): Promise<Response> };
  ADMIN_ACCESS_ISSUER?: string;
  ADMIN_ACCESS_AUDIENCE?: string;
};

const jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export default {
  async fetch(request: Request, env: Env) {
    if (new URL(request.url).hostname !== "admin.mzgstudio.com") {
      return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    const issuer = env.ADMIN_ACCESS_ISSUER;
    const audience = env.ADMIN_ACCESS_AUDIENCE;
    const token = request.headers.get("Cf-Access-Jwt-Assertion");
    if (issuer && /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) && audience && token) {
      try {
        const keys = jwks.get(issuer) ?? createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
        jwks.set(issuer, keys);
        const { payload } = await jwtVerify(token, keys, {
          issuer, audience, algorithms: ["RS256"], requiredClaims: ["exp", "sub", "email"],
        });
        if (typeof payload.email === "string" && payload.email) return env.ASSETS.fetch(request);
      } catch { /* An unverifiable assertion cannot serve admin content. */ }
    }
    return new Response("Cloudflare Access is required", {
      status: 403,
      headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
    });
  },
};
