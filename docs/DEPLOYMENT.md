# Deployment and recovery

Install Node 22 and the pnpm version in the root package manifest. Run CI before deploying. Workers Builds uses the app-specific commands in the Cloudflare setup guide. Keep production Cloudflare credentials out of Pull Request workflows.

Before deploying the API, apply D1 migrations with `pnpm --dir apps/api exec wrangler d1 migrations apply DB --remote --config ../../infra/cloudflare/production.wrangler.jsonc`. Generate the seed SQL from a clean baseline build with `MZG_OWNER_EMAIL=...` and import it once. Repeating the same seed leaves prior edits intact. Back up production before migration and store the private dump outside the repository.

Use `scripts/backup-d1.sh DB backup.sql` to export D1 and `scripts/restore-d1-local.sh backup.sql <new-directory>` to rehearse recovery into isolated local storage. For production recovery import a verified dump into a fresh replacement database, confirm counts and bindings, then switch Worker configuration in a coordinated release. Keep R2 assets available for publications you may need to restore.

For website rollback, select an earlier successful publication from the admin. This creates a new job with that snapshot and promotes the pointer only after the deployment marker matches. Cloudflare Workers has a separate dashboard rollback for deployments; coordinate it with the API publication pointer if used outside the CMS.

The manual **Deploy API** GitHub workflow runs from main using a protected production environment. Configure `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and `MZG_WRANGLER_CONFIG` as environment secrets. The last secret contains the filled production Wrangler file. Worker secrets must be configured in Cloudflare separately.

## Workspace-root detection

Replace the generic `npx wrangler deploy` command with `pnpm deploy:web`, `pnpm deploy:admin`, or `pnpm deploy:api` for the corresponding Worker. Keep the Cloudflare build root at the repository root. API deploy resolves only `infra/cloudflare/production.wrangler.jsonc` after validation and verifies actual account resources before invoking Wrangler. Run `pnpm dry-run:web`, `pnpm dry-run:admin` and `pnpm dry-run:api` after building to check each bundle. The last command requires the actual production binding and Access settings.

[App-specific settings and required credentials](CLOUDFLARE_SETUP.md)

### If a hosted API build detects Hono

In **mzgstudio-api → Settings → Builds**, use the repository root, set **Build command** to `pnpm validate:production`, and set **Deploy command** to `pnpm deploy:api`. A bare `pnpm --filter @mzg/api exec wrangler deploy` invokes framework auto-detection because the production config is generated under `infra/cloudflare`. The regular `pnpm --filter @mzg/api build` is a bundle check using `wrangler.bundle.jsonc` with no resource bindings. The development server alone uses `wrangler.local.jsonc`.

The pnpm workspace skips the unused next-intl extraction dependency's `@swc/core` install hook. Next.js uses its own `@next/swc` compiler for the build. The site loads existing translations without running next-intl message extraction.

On hosted Workers Builds, both `pnpm validate:production` and the older `pnpm --filter @mzg/api build` validate the account's real production bindings and write an ignored Wrangler deployment pointer in `apps/api/.wrangler/deploy/config.json`. If the dashboard still invokes bare Wrangler from `apps/api`, it follows that pointer. A missing credential or invalid binding stops the build before a pointer is created. The explicit `pnpm deploy:api` command is still the standard deploy command.
