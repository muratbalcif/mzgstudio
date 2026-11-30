# Deployment and recovery

Install Node 22 and the pnpm version in the root package manifest. Run CI before deploying. Git pushes trigger the two configured Pages projects; deploying the Worker is a separate explicit action from the production configuration. Keep production Cloudflare credentials out of Pull Request workflows.

Before deploying the API, apply D1 migrations with `pnpm --dir apps/api exec wrangler d1 migrations apply DB --remote --config ../../infra/cloudflare/production.wrangler.jsonc`. Generate the seed SQL from a clean baseline build with `MZG_OWNER_EMAIL=...` and import it once. Repeating the same seed leaves prior edits intact. Back up production before migration and store the private dump outside the repository.

Use `scripts/backup-d1.sh DB backup.sql` to export D1 and `scripts/restore-d1-local.sh backup.sql <new-directory>` to rehearse recovery into isolated local storage. For production recovery import a verified dump into a fresh replacement database, confirm counts and bindings, then switch Worker configuration in a coordinated release. Keep R2 assets available for publications you may need to restore.

For website rollback, select an earlier successful publication from the admin. This creates a new job with that snapshot and promotes the pointer only after the deployment marker matches. Cloudflare Pages has a separate dashboard rollback for static artifacts; coordinate it with the API publication pointer if used outside the CMS.

The manual **Deploy API** GitHub workflow runs from main using a protected production environment. Configure `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and `MZG_WRANGLER_CONFIG` as environment secrets. The last secret contains the filled production Wrangler file. Worker secrets must be configured in Cloudflare separately.
