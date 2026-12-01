# Cloudflare Workers setup

Keep **Root directory** at the repository root in all three Workers Builds projects. Use Node.js 22 and the repo's pinned pnpm version. The deploy scripts target an explicit app and Wrangler config.

| Worker | Custom domain | Build command | Deploy command |
| --- | --- | --- | --- |
| `mzgstudio-web` | `mzgstudio.com` | `pnpm build:web` | `pnpm deploy:web` |
| `mzgstudio-admin` | `admin.mzgstudio.com` | `pnpm build:admin` | `pnpm deploy:admin` |
| `mzgstudio-api` | `api.mzgstudio.com` | `pnpm validate:production` | `pnpm deploy:api` |

Use separate Workers. Web and admin serve `apps/web/out` and `apps/admin/dist` through Workers Static Assets. Web retains its redirects, headers and custom 404. Admin uses SPA fallback behind its Access guard. Only the API has D1, KV and R2 bindings. Each Worker disables its `workers.dev` and default preview URLs. If migrating from Pages, coordinate reassignment of the existing custom domains in Cloudflare. Verify new deployments before removing old projects. [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) · [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

## API production bindings

Use existing production resources in the Cloudflare account. Keep the R2 bucket private.

| Variable | Value to obtain from Cloudflare |
| --- | --- |
| `CLOUDFLARE_D1_NAME` and `CLOUDFLARE_D1_ID` | D1 database name and UUID |
| `CLOUDFLARE_KV_ID` | KV namespace ID |
| `CLOUDFLARE_R2_BUCKET` | Private R2 bucket name |
| `CLOUDFLARE_ACCESS_ISSUER` | API Access team URL, including `https://` |
| `CLOUDFLARE_ACCESS_AUDIENCE` | Audience (AUD) of the API Access application |
| `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` | Account ID and token authorized to read resource metadata and deploy the Worker. Migrations also need D1 write access. |

Supply those values through the API Workers Builds environment or the protected GitHub production environment. The alternative is a complete, comment-free JSON `MZG_WRANGLER_CONFIG` secret based on `infra/cloudflare/production.wrangler.example.jsonc`. Use one binding input method. The validator writes the ignored `infra/cloudflare/production.wrangler.jsonc` only after validating it. Production deploy also checks that D1, KV and R2 exist in the configured account. The local config is `apps/api/wrangler.local.jsonc`.

## Access and runtime settings

1. Create a Cloudflare Access application for all paths on `admin.mzgstudio.com` and an application for `api.mzgstudio.com/api/v1/admin/*`. Restrict both to authorized identities. Set the admin Worker's runtime variables `ADMIN_ACCESS_ISSUER` and `ADMIN_ACCESS_AUDIENCE` from the **admin** Access application. The admin Worker refuses to serve assets until those values and a valid assertion are present.
2. Leave admin previews disabled. If previews are needed later, provision separate Access-protected preview hosts and explicitly allow those hosts in the admin Worker before enabling them. Check that an anonymous request to the admin HTML and asset paths receives an Access challenge or denial.
3. Allow credentialed CORS preflight from `https://admin.mzgstudio.com` in the API Access policy, with `Content-Type` and `X-MZG-Request` headers. Public and build API routes retain their separate authentication rules.
4. Set API Worker secrets `RATE_LIMIT_SALT`, `TURNSTILE_SECRET`, `PUBLICATION_BUILD_TOKEN`, and `WEB_DEPLOY_HOOK`. Create the hook in **mzgstudio-web → Settings → Builds → Deploy Hooks**. It uses the Workers Builds hook endpoint rather than the old Pages hook. Configure the allowed Turnstile hostname. Optional settings are listed in `apps/api/.dev.vars.example`.
5. Set web build variables `PUBLICATION_API=https://api.mzgstudio.com`, `NEXT_PUBLIC_API_ORIGIN=https://api.mzgstudio.com` and `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, and set the matching `PUBLICATION_BUILD_TOKEN` as a web build secret. Enable snapshot builds after migrating and seeding D1. Set admin build variable `VITE_API_ORIGIN=https://api.mzgstudio.com`. [Workers Builds deploy hooks](https://developers.cloudflare.com/workers/ci-cd/builds/deploy-hooks/) · [Protecting Cloudflare previews](https://developers.cloudflare.com/workers/previews/custom-domains/)
