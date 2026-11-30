export interface Env {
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
  PAGES_DEPLOY_HOOK?: string;
  RATE_LIMIT_SALT?: string;
  SCHEDULED_STORE_SYNC?: string;
  RESEND_API_KEY?: string;
  CONTACT_NOTIFY_FROM?: string;
  CONTACT_NOTIFY_TO?: string;
}
export const now = () => new Date().toISOString();
export const id = () => crypto.randomUUID();
