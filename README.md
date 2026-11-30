# MZG Studio

A pnpm/Turborepo workspace for the existing Next.js portfolio, React admin, and Cloudflare Worker API.

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Run `pnpm --filter @mzg/web dev` for the existing site or `pnpm --filter @mzg/admin dev` for the dashboard. Admin requests require a configured Cloudflare Access identity. For local data, set `MZG_OWNER_EMAIL` to your authorized address and run `bash scripts/seed-local.sh`. Run `pnpm --filter @mzg/api dev` after configuring the variables in `apps/api/.dev.vars.example`. Never use production secrets in an untrusted preview.

The web export is in `apps/web/out`. To verify it, start `pnpm --filter @mzg/api exec wrangler pages dev ../web/out --port 3000` and run `pnpm test:seo` separately. Run admin desktop and mobile tests with `pnpm --filter @mzg/admin exec playwright test`.

Store syncing remains available via `pnpm sync:stores` for the bundled catalog. For the CMS, use the store integration screen and apply reviewed results. Production Pages builds read immutable snapshots with the configured build secret.

- [Architecture](docs/ARCHITECTURE.md)
- [Cloudflare setup](docs/CLOUDFLARE_SETUP.md)
- [Admin guide](docs/ADMIN_GUIDE.md)
- [API](docs/API.md)
- [Security](docs/SECURITY.md)
- [Deployment and recovery](docs/DEPLOYMENT.md)
- [Implementation status](docs/IMPLEMENTATION_STATUS.md)
