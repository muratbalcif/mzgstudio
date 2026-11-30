# Cloudflare setup

Use separate bindings and credentials in development and production.

1. Create a D1 database, a private R2 bucket, and a KV namespace in your Cloudflare account. Review the plan and limits before creating resources. Keep R2 public access off.
2. Copy `infra/cloudflare/production.wrangler.example.jsonc` to `production.wrangler.jsonc` in the same directory. Fill in the real resource IDs and hostname settings. Keep Workers preview URLs disabled.
3. Configure Cloudflare Access for `admin.mzgstudio.com/*`, its generated Pages host (including preview hosts), and `api.mzgstudio.com/api/v1/admin/*`. Use a tightly scoped identity policy and the API application's audience for the Worker. Configure Access to answer CORS preflight for the admin origin with credentials, the listed methods, and the `Content-Type` and `X-MZG-Request` headers. Exclude public and build API endpoints from the Access login policy. Protect Pages previews before sharing them.
4. Configure `RATE_LIMIT_SALT`, `TURNSTILE_SECRET`, `PUBLICATION_BUILD_TOKEN`, and `PAGES_DEPLOY_HOOK` as Worker secrets. Configure the allowed Turnstile hostname and set the matching public site key in Pages. Use a different build token from the deploy hook.
5. Create the two Git-integrated Pages projects. For the web project build `pnpm --filter @mzg/web build` and publish `apps/web/out`. For the admin project build `pnpm --filter @mzg/admin build` and publish `apps/admin/dist`. Both use the repository root and Node 22. Set `PUBLICATION_API` and the matching build token in the web production environment, and set `VITE_API_ORIGIN` in admin. Add the domains through Pages Custom domains.
6. Apply migrations and seed before enabling the web production snapshot settings. Confirm the Web/Worker URLs, then create the web production deployment hook and set it as a Worker secret.

Optional settings include a daily store-preview sync at 03:00 UTC via `SCHEDULED_STORE_SYNC=true` and generic inbox notifications through Resend. Configure `RESEND_API_KEY`, `CONTACT_NOTIFY_FROM`, and `CONTACT_NOTIFY_TO` only if notifications are desired. Notifications omit all contact message details.
