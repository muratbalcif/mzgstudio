#!/usr/bin/env bash
set -euo pipefail
if [[ $# != 2 ]]; then
  echo "Usage: $0 <D1 binding or name> <backup.sql>" >&2
  exit 2
fi
root="$(cd "$(dirname "$0")/.." && pwd)"
if [[ -e "$2" ]]; then echo "Backup destination already exists" >&2; exit 2; fi
umask 077
pnpm --dir "$root/apps/api" exec wrangler d1 export "$1" --remote --config "$root/infra/cloudflare/production.wrangler.jsonc" --output "$PWD/$2"
