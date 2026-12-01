import { mkdir, readFile, writeFile, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const templatePath = new URL("../infra/cloudflare/production.wrangler.example.jsonc", import.meta.url);
const configPath = new URL("../infra/cloudflare/production.wrangler.jsonc", import.meta.url);
const deployPointer = new URL("../apps/api/.wrangler/deploy/config.json", import.meta.url);
const hostedBuild = Boolean(process.env.WORKERS_CI && !["0", "false"].includes(process.env.WORKERS_CI));
const setting = {
  d1Name: "CLOUDFLARE_D1_NAME", d1Id: "CLOUDFLARE_D1_ID", kvId: "CLOUDFLARE_KV_ID",
  r2: "CLOUDFLARE_R2_BUCKET", issuer: "CLOUDFLARE_ACCESS_ISSUER", audience: "CLOUDFLARE_ACCESS_AUDIENCE",
};

function parse(text, source) {
  try { return JSON.parse(text); }
  catch { throw new Error(`${source} must contain valid JSON without comments.`); }
}

function replaceBindings(template, bindings) {
  const config = structuredClone(template);
  config.d1_databases[0].database_name = bindings.d1Name;
  config.d1_databases[0].database_id = bindings.d1Id;
  config.kv_namespaces[0].id = bindings.kvId;
  config.r2_buckets[0].bucket_name = bindings.r2;
  config.vars.ACCESS_ISSUER = bindings.issuer;
  config.vars.ACCESS_AUDIENCE = bindings.audience;
  if (bindings.scheduled === "true") config.vars.SCHEDULED_STORE_SYNC = "true";
  return config;
}

function validated(template, candidate) {
  const bindings = {
    d1Name: candidate?.d1_databases?.[0]?.database_name,
    d1Id: candidate?.d1_databases?.[0]?.database_id,
    kvId: candidate?.kv_namespaces?.[0]?.id,
    r2: candidate?.r2_buckets?.[0]?.bucket_name,
    issuer: candidate?.vars?.ACCESS_ISSUER,
    audience: candidate?.vars?.ACCESS_AUDIENCE,
    scheduled: candidate?.vars?.SCHEDULED_STORE_SYNC,
  };
  const uuid = /^(?!00000000-0000-0000-0000-000000000000$)[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  const hexId = /^(?!0{32}$)[a-f0-9]{32}$/i;
  const checks = {
    d1Name: (s) => /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(s) && !/local|placeholder|^your-/i.test(s),
    d1Id: (s) => uuid.test(s), kvId: (s) => hexId.test(s),
    r2: (s) => /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(s) && !/local|placeholder|^your-/.test(s),
    issuer: (s) => /^https:\/\/(?!your-)[a-z0-9-]+\.cloudflareaccess\.com$/.test(s),
    audience: (s) => /^(?!0{64}$)[a-f0-9]{64}$/i.test(s),
  };
  const invalid = Object.keys(checks).filter((key) => typeof bindings[key] !== "string" || !checks[key](bindings[key]));
  if (invalid.length) throw new Error(`Production settings missing or invalid: ${invalid.map((key) => setting[key]).join(", ")}.`);
  const config = replaceBindings(template, bindings);
  // Enforce the checked-in production contract and reject unexpected vars or bindings.
  const equal = (left, right) => {
    if (left === right) return true;
    if (!left || !right || typeof left !== "object" || typeof right !== "object" || Array.isArray(left) !== Array.isArray(right)) return false;
    const keys = Object.keys(left);
    return keys.length === Object.keys(right).length && keys.every((key) => Object.hasOwn(right, key) && equal(left[key], right[key]));
  };
  if (!equal(candidate, config)) throw new Error("Production configuration must match the checked-in template apart from resource IDs, Access settings, and scheduled sync. Do not put secrets in vars.");
  return config;
}

async function verifyAccount(config) {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!account || !/^[a-f0-9]{32}$/i.test(account) || !token) throw new Error("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to verify production resources.");
  const base = `https://api.cloudflare.com/client/v4/accounts/${account}`;
  const d1 = config.d1_databases[0];
  const kv = config.kv_namespaces[0];
  const r2 = config.r2_buckets[0];
  await Promise.all([
    ["D1", `d1/database/${d1.database_id}`, (result) => result?.uuid === d1.database_id && result?.name === d1.database_name],
    ["KV", `storage/kv/namespaces/${kv.id}`, (result) => result?.id === kv.id],
    ["R2", `r2/buckets/${r2.bucket_name}`, (result) => result?.name === r2.bucket_name],
  ].map(async ([label, path, matches]) => {
    const response = await fetch(`${base}/${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000), redirect: "error" });
    const body = await response.json();
    if (!response.ok || !body.success || !matches(body.result)) throw new Error(`${label} resource could not be verified in the configured Cloudflare account (HTTP ${response.status}). Check the binding and token permissions.`);
  }));
}

try {
  if (hostedBuild) await rm(deployPointer, { force: true });
  const template = parse(await readFile(templatePath, "utf8"), "Production template");
  const providedCount = Object.values(setting).filter((key) => process.env[key]).length;
  let candidate;
  if (providedCount) {
    const bindings = Object.fromEntries(Object.entries(setting).map(([key, variable]) => [key, process.env[variable]]));
    candidate = replaceBindings(template, { ...bindings, scheduled: process.env.SCHEDULED_STORE_SYNC });
  } else if (process.env.MZG_WRANGLER_CONFIG) {
    candidate = parse(process.env.MZG_WRANGLER_CONFIG, "MZG_WRANGLER_CONFIG");
  } else {
    const existing = await readFile(configPath, "utf8").catch((error) => {
      if (error.code !== "ENOENT") throw error;
      throw new Error(`No production Wrangler configuration. Set ${Object.values(setting).join(", ")} or provide a completed MZG_WRANGLER_CONFIG. See docs/CLOUDFLARE_SETUP.md.`);
    });
    candidate = parse(existing, "Production Wrangler configuration");
  }
  const config = validated(template, candidate);
  if (hostedBuild || process.argv.includes("--verify-account")) await verifyAccount(config);
  const temporary = new URL(`${configPath.href}.${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, JSON.stringify(config, null, 2) + "\n", { mode: 0o600 });
    await rename(temporary, configPath);
  } finally { await rm(temporary, { force: true }); }
  if (hostedBuild) {
    await mkdir(new URL("./", deployPointer), { recursive: true });
    const pointerTemp = new URL(`${deployPointer.href}.${randomUUID()}.tmp`);
    try {
      await writeFile(pointerTemp, JSON.stringify({ configPath: "../../../../infra/cloudflare/production.wrangler.jsonc" }) + "\n", { mode: 0o600 });
      await rename(pointerTemp, deployPointer);
    } finally { await rm(pointerTemp, { force: true }); }
  }
  console.log("Validated production API Wrangler configuration.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Production Wrangler validation failed.");
  process.exitCode = 1;
}
