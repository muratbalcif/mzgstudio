/**
 * Authenticates Google Play RTDN Pub/Sub push requests.
 * Prefers OIDC JWT verification when GOOGLE_RTDN_OIDC_AUDIENCE is configured;
 * falls back to shared bearer secret for local/staging.
 */

type JwtHeader = { alg?: string; kid?: string; typ?: string };
type JwtPayload = {
  iss?: string;
  aud?: string | string[];
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean | string;
  sub?: string;
};

const GOOGLE_ISSUERS = new Set([
  "https://accounts.google.com",
  "accounts.google.com",
]);
const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

let cachedKeys: { fetchedAt: number; keys: JsonWebKey[] } | null = null;

export async function authenticateRtdn(
  authorization: string | undefined,
  env: {
    GOOGLE_RTDN_PUSH_SECRET?: string;
    GOOGLE_RTDN_OIDC_AUDIENCE?: string;
    GOOGLE_RTDN_OIDC_EMAILS?: string;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (!authorization?.startsWith("Bearer ")) return false;
  const token = authorization.slice("Bearer ".length).trim();
  if (!token) return false;

  if (env.GOOGLE_RTDN_OIDC_AUDIENCE) {
    return verifyGoogleOidc(token, env, fetchImpl);
  }

  const expected = env.GOOGLE_RTDN_PUSH_SECRET;
  if (!expected) return false;
  return token === expected;
}

async function verifyGoogleOidc(
  token: string,
  env: {
    GOOGLE_RTDN_OIDC_AUDIENCE?: string;
    GOOGLE_RTDN_OIDC_EMAILS?: string;
  },
  fetchImpl: typeof fetch,
): Promise<boolean> {
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  let header: JwtHeader;
  let payload: JwtPayload;
  try {
    header = JSON.parse(base64UrlDecode(parts[0]!)) as JwtHeader;
    payload = JSON.parse(base64UrlDecode(parts[1]!)) as JwtPayload;
  } catch {
    return false;
  }
  if (header.alg !== "RS256" || !header.kid) return false;
  if (!payload.iss || !GOOGLE_ISSUERS.has(payload.iss)) return false;
  const audience = env.GOOGLE_RTDN_OIDC_AUDIENCE!;
  const audOk = Array.isArray(payload.aud)
    ? payload.aud.includes(audience)
    : payload.aud === audience;
  if (!audOk) return false;
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp < now - 30) return false;
  if (typeof payload.iat === "number" && payload.iat > now + 60) return false;

  if (env.GOOGLE_RTDN_OIDC_EMAILS) {
    const allowed = new Set(
      env.GOOGLE_RTDN_OIDC_EMAILS.split(",").map((value) => value.trim().toLowerCase()).filter(Boolean),
    );
    const email = (payload.email ?? "").toLowerCase();
    if (!email || !allowed.has(email)) return false;
    if (payload.email_verified !== true && payload.email_verified !== "true") return false;
  }

  const keys = await loadGoogleJwks(fetchImpl);
  const jwk = keys.find((key) => (key as JsonWebKey & { kid?: string }).kid === header.kid);
  if (!jwk) return false;

  try {
    const cryptoKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const signature = base64UrlToBytes(parts[2]!);
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5", cryptoKey, signature, data);
  } catch {
    return false;
  }
}

async function loadGoogleJwks(fetchImpl: typeof fetch): Promise<JsonWebKey[]> {
  if (cachedKeys && Date.now() - cachedKeys.fetchedAt < 60 * 60_000) {
    return cachedKeys.keys;
  }
  const response = await fetchImpl(JWKS_URL);
  if (!response.ok) throw new Error("jwks_unavailable");
  const body = await response.json() as { keys?: JsonWebKey[] };
  cachedKeys = { fetchedAt: Date.now(), keys: body.keys ?? [] };
  return cachedKeys.keys;
}

function base64UrlDecode(value: string): string {
  return new TextDecoder().decode(base64UrlToBytes(value));
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/")
    + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
