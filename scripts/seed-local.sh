#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
(cd apps/web && node scripts/prepare-snapshot.mjs)
pnpm exec tsx scripts/seed.ts > "$tmp"
cd apps/api
pnpm exec wrangler d1 migrations apply DB --config wrangler.local.jsonc --local
pnpm exec wrangler d1 execute DB --config wrangler.local.jsonc --local --file "$tmp"
