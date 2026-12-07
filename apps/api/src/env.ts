import type { GatewayEnv } from "./reflex-rush/gateway";

export interface Env extends GatewayEnv {
  DB: D1Database;
  MEDIA: R2Bucket;
  PUBLIC_CACHE: KVNamespace;
  APP_ENV: string;
  ACCESS_ISSUER?: string;
  ACCESS_AUDIENCE?: string;
  ADMIN_ORIGIN?: string;
  WEB_ORIGIN?: string;
  API_HOST?: string;
  TURNSTILE_SECRET?: string;
  PUBLICATION_BUILD_TOKEN?: string;
  WEB_DEPLOY_HOOK?: string;
  RATE_LIMIT_SALT?: string;
  SCHEDULED_STORE_SYNC?: string;
  RESEND_API_KEY?: string;
  CONTACT_NOTIFY_FROM?: string;
  CONTACT_NOTIFY_TO?: string;
  /** Firebase project ID for Reflex Rush (and other) player ID tokens. */
  FIREBASE_PROJECT_ID?: string;
  /** AES key material for encrypted purchase-token storage (Wrangler secret). */
  PURCHASE_TOKEN_SECRET?: string;
  /** HMAC secret for server-to-server grant calls to app backends. */
  PURCHASE_GRANT_SECRET?: string;
  /** Google Play service account JSON (Wrangler secret, never committed). */
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON?: string;
  /** Shared bearer secret for Google RTDN push endpoint (legacy / local). */
  GOOGLE_RTDN_PUSH_SECRET?: string;
  /**
   * Google Pub/Sub push OIDC audience (typically the full HTTPS webhook URL).
   * When set, Authorization Bearer JWTs are verified against Google's JWKS.
   */
  GOOGLE_RTDN_OIDC_AUDIENCE?: string;
  /** Optional allow-list of Pub/Sub service-account emails (comma-separated). */
  GOOGLE_RTDN_OIDC_EMAILS?: string;
}
export const now = () => new Date().toISOString();
export const id = () => crypto.randomUUID();
