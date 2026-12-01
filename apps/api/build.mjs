import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const hosted = Boolean(process.env.WORKERS_CI && !["0", "false"].includes(process.env.WORKERS_CI));
const productionScript = fileURLToPath(new URL("../../scripts/production-wrangler.mjs", import.meta.url));

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (hosted) run(process.execPath, [productionScript]);
const config = hosted ? "../../infra/cloudflare/production.wrangler.jsonc" : "wrangler.bundle.jsonc";
run(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "deploy", "--config", config, "--dry-run", "--outdir", "dist"]);
