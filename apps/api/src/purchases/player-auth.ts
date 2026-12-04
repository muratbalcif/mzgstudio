import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { Env } from "../env";

export type PlayerIdentity = {
  uid: string;
  email?: string;
  firebaseProjectId: string;
};

const keySets = new Map<string, JWTVerifyGetKey>();

/** Verifies a Firebase ID token. Never trusts a client-supplied playerId. */
export async function authenticatePlayer(env: Env, authorization?: string): Promise<PlayerIdentity | undefined> {
  if (!authorization?.startsWith("Bearer ") || !env.FIREBASE_PROJECT_ID) return;
  const token = authorization.slice("Bearer ".length).trim();
  if (!token) return;
  const projectId = env.FIREBASE_PROJECT_ID;
  const issuer = `https://securetoken.google.com/${projectId}`;
  try {
    let key = keySets.get(issuer);
    if (!key) {
      key = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
      keySets.set(issuer, key);
    }
    const { payload } = await jwtVerify(token, key, {
      issuer,
      audience: projectId,
      algorithms: ["RS256"],
      requiredClaims: ["sub", "exp", "iat", "aud", "iss"],
    });
    if (typeof payload.sub !== "string" || !payload.sub) return;
    return {
      uid: payload.sub,
      email: typeof payload.email === "string" ? payload.email.toLowerCase() : undefined,
      firebaseProjectId: projectId,
    };
  } catch {
    return;
  }
}
