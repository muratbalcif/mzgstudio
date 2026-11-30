import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { adminUsers } from "@mzg/database";
import { roles, type Role } from "@mzg/shared";
import type { Env } from "./env";

export type Actor = { id: string; email: string; role: Role };
const keySets = new Map<string, JWTVerifyGetKey>();

export async function verifyIdentity(token: string, issuer: string, audience: string, key?: JWTVerifyGetKey) {
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) || !audience) throw new Error("Invalid Access configuration");
  if (!key) {
    key = keySets.get(issuer) ?? createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
    keySets.set(issuer, key);
  }
  const { payload } = await jwtVerify(token, key, { issuer, audience, algorithms: ["RS256"], requiredClaims: ["exp", "sub", "email"] });
  if (typeof payload.email !== "string") throw new Error("Access email missing");
  return payload.email.toLowerCase();
}

export async function authenticate(env: Env, token?: string): Promise<Actor | undefined> {
  if (!token || !env.ACCESS_ISSUER || !env.ACCESS_AUDIENCE) return;
  let email: string;
  try { email = await verifyIdentity(token, env.ACCESS_ISSUER, env.ACCESS_AUDIENCE); }
  catch { return; }
  const [actor] = await drizzle(env.DB).select().from(adminUsers).where(and(eq(adminUsers.email, email), eq(adminUsers.active, true)));
  const role = roles.find((value) => value === actor?.role);
  if (actor && role) return { id: actor.id, email: actor.email, role };
}

export async function limit(env: Env, scope: string, identity: string, max: number, seconds: number) {
  if (!env.RATE_LIMIT_SALT) return false;
  const time = Math.floor(Date.now() / 1000);
  const slot = Math.floor(time / seconds);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${env.RATE_LIMIT_SALT}:${scope}:${slot}:${identity}`));
  const key = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const result = await env.DB.prepare("INSERT INTO rate_limits VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET hits=hits+1 RETURNING hits")
    .bind(key, (slot + 1) * seconds).first<{ hits: number }>();
  return !!result && result.hits <= max;
}
