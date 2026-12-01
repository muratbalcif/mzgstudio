#!/usr/bin/env bash
set -euo pipefail
if [[ $# != 2 || ! -f "$1" || -e "$2" ]]; then
  echo "Usage: $0 <backup.sql> <new local persistence directory>" >&2
  exit 2
fi
root="$(cd "$(dirname "$0")/.." && pwd)"
pnpm --dir "$root/apps/api" exec wrangler d1 execute DB --config wrangler.local.jsonc --local --persist-to "$PWD/$2" --file "$PWD/$1"
