import { Hono } from "hono";
import { id, now, type Env } from "./env";
import { audit, list, mutate, unpack, type Api, type Row } from "./repository";
import type { Actor } from "./security";

export const publicationRoutes = new Hono<Api>();

export async function activeSnapshot(env: Env) {
  const row = await env.DB.prepare("SELECT id,snapshot FROM publication_jobs WHERE status='SUCCEEDED' ORDER BY rowid DESC LIMIT 1").first<{id:string;snapshot:string}>();
  return row ? { id:row.id, ...JSON.parse(row.snapshot) } as Snapshot : undefined;
}

interface Snapshot {
  id: string;
  products: Row[];
  legal: Record<string, Record<string, Row>>;
  legalProductNames: Record<string, string>;
  settings: Row;
  appAds: string;
  media: Row[];
}

async function snapshot(env: Env) {
  const db=env.DB;
  const [products, legalRows, settingsRows, sellers, media, social]=(await db.batch<Row>([
    db.prepare("SELECT * FROM products WHERE status='PUBLISHED' AND deleted_at IS NULL ORDER BY display_order,id"),
    db.prepare("SELECT p.slug,p.name,d.kind,v.payload,v.version FROM legal_documents d JOIN products p ON p.id=d.product_id JOIN legal_document_versions v ON v.id=d.published_version_id WHERE (p.status='PUBLISHED' OR (d.kind='privacy' AND p.status!='ARCHIVED')) AND p.deleted_at IS NULL"),
    db.prepare("SELECT payload FROM site_settings WHERE id='global'"),
    db.prepare("SELECT s.* FROM ad_sellers s JOIN ad_networks n ON n.id=s.network_id WHERE s.enabled=1 AND s.verified=1 AND n.enabled=1 ORDER BY s.domain,s.publisher_id"),
    db.prepare("SELECT DISTINCT m.id,m.mime,m.width,m.height,m.alt FROM media_assets m JOIN product_media pm ON pm.asset_id=m.id JOIN products p ON p.id=pm.product_id WHERE p.status='PUBLISHED' AND p.deleted_at IS NULL AND m.deleted_at IS NULL"),
    db.prepare("SELECT label,url FROM social_links ORDER BY display_order,id"),
  ])).map(({results})=>results);
  const [settings]=settingsRows;
  if (!products.length) throw new Error("NO_PUBLISHED_PRODUCTS");
  const legal: Record<string, Record<string, Row>> = Object.create(null);
  const legalProductNames: Record<string,string> = Object.create(null);
  for (const row of legalRows) {
    const slug = String(row.slug);
    legalProductNames[slug] = String(row.name);
    legal[slug] ??= Object.create(null);
    const { body, effective, updated, sourceUpdated, sources, review } = JSON.parse(String(row.payload));
    legal[slug][String(row.kind)] = { body, effective, updated, sourceUpdated, sources, review, version: String(row.version) };
  }
  return {
    products: products.map((row) => unpack(row).payload), legal, legalProductNames,
    settings: { ...(settings ? JSON.parse(String(settings.payload)) : {}), social },
    media: media.map((item) => ({ ...item, alt: JSON.parse(String(item.alt)) })),
    appAds: sellers.map((row) => [row.domain,row.publisher_id,row.relationship,row.certification].filter(Boolean).join(", ")).join("\n") + (sellers.length ? "\n" : ""),
  };
}

type Change = { kind: string; action: "added" | "removed" | "updated"; name: string };
type Content = Omit<Snapshot, "id">;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What a publication changes on the website compared with the live snapshot. */
export function changes(next: Content, prior?: Partial<Content>): Change[] {
  const out: Change[] = [];
  const key = (row: Row) => String(row.id ?? row.slug);
  const before = new Map((prior?.products ?? []).map((row) => [key(row), row]));
  for (const row of next.products) {
    const old = before.get(key(row));
    before.delete(key(row));
    if (!old) out.push({ kind: "product", action: "added", name: String(row.name ?? key(row)) });
    else if (!same(old, row)) out.push({ kind: "product", action: "updated", name: String(row.name ?? key(row)) });
  }
  for (const row of before.values()) out.push({ kind: "product", action: "removed", name: String(row.name ?? key(row)) });
  const legalKeys = new Set([...Object.keys(next.legal), ...Object.keys(prior?.legal ?? {})]);
  for (const slug of legalKeys) {
    const kinds = new Set([...Object.keys(next.legal[slug] ?? {}), ...Object.keys(prior?.legal?.[slug] ?? {})]);
    for (const kind of kinds) {
      const a = prior?.legal?.[slug]?.[kind], b = next.legal[slug]?.[kind];
      if (!same(a, b)) out.push({ kind: "legal", action: !a ? "added" : !b ? "removed" : "updated", name: `${next.legalProductNames?.[slug] ?? slug} · ${kind}` });
    }
  }
  if (!same(prior?.settings, next.settings)) out.push({ kind: "settings", action: "updated", name: "site" });
  if ((prior?.appAds ?? "") !== next.appAds) out.push({ kind: "appAds", action: "updated", name: "app-ads.txt" });
  return out;
}

function deployHook(env: Env) {
  if (!env.WEB_DEPLOY_HOOK) return;
  const url = new URL(env.WEB_DEPLOY_HOOK);
  if (url.origin !== "https://api.cloudflare.com" || !/^\/client\/v4\/workers\/builds\/deploy_hooks\/[^/]+$/.test(url.pathname)) return;
  return url;
}

async function trigger(env: Env, job: string) {
  const hook = deployHook(env);
  if (!hook) throw new Error("DEPLOY_HOOK_MISSING");
  // Workers reject redirect:"error"; "manual" leaves a redirect as a non-ok response.
  // A transport failure may be ambiguous: leave the job pending for reconciliation.
  const response = await fetch(hook, { method: "POST", signal: AbortSignal.timeout(10000), redirect: "manual" });
  if (!response.ok) {
    await env.DB.prepare("UPDATE publication_jobs SET status='FAILED',message=?,updated_at=? WHERE id=? AND status='PENDING'").bind(`Workers Builds hook HTTP ${response.status}`,now(),job).run();
    throw new Error("DEPLOY_HOOK_FAILED");
  }
  await env.DB.prepare("UPDATE publication_jobs SET status='DEPLOYING', updated_at=? WHERE id=? AND status='PENDING'").bind(now(),job).run();
}

publicationRoutes.get("/", async (c) => c.json({ items: (await list(c.env.DB,"SELECT id,status,previous_id,created_at,updated_at,message,changes FROM publication_jobs ORDER BY created_at DESC LIMIT 100"))
  .map((row) => ({ ...row, changes: row.changes ? JSON.parse(String(row.changes)) : null })) }));
publicationRoutes.get("/preview", async (c) => {
  try { return c.json({ changes: changes(await snapshot(c.env), await activeSnapshot(c.env)) }); }
  catch (error) { return c.json({ error: error instanceof Error ? error.message : "PREVIEW_FAILED" }, 409); }
});
/** The live content with only the given products replaced, so unrelated unpublished edits stay unpublished. */
export function onlyProducts(next: Content, { id: _id, ...prior }: Snapshot, slugs: Set<string>): Content {
  const products = next.products.filter((row) => slugs.has(String(row.slug)));
  const used = new Set(products.flatMap((row) => [row.iconAsset, row.coverAsset, ...(Array.isArray(row.screenshotAssets) ? row.screenshotAssets : [])]));
  const live = new Set(prior.media.map((item) => item.id));
  return {
    ...prior,
    products: [...prior.products.filter((row) => !slugs.has(String(row.slug))), ...products],
    media: [...prior.media, ...next.media.filter((item) => used.has(item.id) && !live.has(item.id))],
  };
}

export async function publish(env: Env, actor: Actor, slugs?: Set<string>): Promise<{ id?: string; error?: string }> {
  if (!deployHook(env)) return { error: "DEPLOY_HOOK_MISSING" };
  const job = id();
  const full = await snapshot(env);
  const prior = await activeSnapshot(env);
  const data = slugs && prior ? onlyProducts(full, prior, slugs) : full;
  const diff = changes(data, prior);
  if (prior && !diff.length) return { error: "NO_CHANGES" };
  await env.DB.batch([
    env.DB.prepare("INSERT INTO publication_jobs (id,status,snapshot,previous_id,created_at,updated_at,changes) VALUES (?,'PENDING',?,?,?,?,?)")
      .bind(job,JSON.stringify(data),prior?.id ?? null,now(),now(),JSON.stringify(diff)),
    audit(env.DB,actor,"publish","publications",job),
  ]);
  try { await trigger(env,job); } catch { return { id: job, error: "DEPLOY_HOOK_FAILED" }; }
  return { id: job };
}

publicationRoutes.post("/", async (c) => {
  const result = await publish(c.env,c.get("actor"));
  return c.json(result, !result.error ? 202 : result.error === "NO_CHANGES" ? 409 : result.error === "DEPLOY_HOOK_MISSING" ? 503 : 502);
});
publicationRoutes.post("/:id/retry", async (c) => {
  if (!deployHook(c.env)) return c.json({error:"DEPLOY_HOOK_MISSING"},503);
  const old = await c.env.DB.prepare("SELECT * FROM publication_jobs WHERE id=? AND status IN ('FAILED','SUCCEEDED')").bind(c.req.param("id")).first();
  if (!old) return c.json({error:"NOT_FOUND"},404);
  const job = id();
  const prior = await activeSnapshot(c.env);
  const diff = changes(JSON.parse(String(old.snapshot)), prior);
  await mutate(c,"publications",old.status === "SUCCEEDED" ? "rollback" : "retry",job,[c.env.DB.prepare("INSERT INTO publication_jobs (id,status,snapshot,previous_id,created_at,updated_at,changes) VALUES (?,'PENDING',?,?,?,?,?)").bind(job,String(old.snapshot),prior?.id ?? null,now(),now(),JSON.stringify(diff))]);
  try { await trigger(c.env,job); } catch { return c.json({error:"DEPLOY_HOOK_FAILED",id:job},502); }
  return c.json({id:job},202);
});
publicationRoutes.post("/reconcile", async (c) => c.json({ status: await reconcile(c.env,c.get("actor").id) }));

export async function reconcile(env: Env, actor: string | null = null) {
  if (!env.WEB_ORIGIN) return "unconfigured";
  const job = await env.DB.prepare("SELECT id,created_at FROM publication_jobs WHERE status IN ('PENDING','DEPLOYING') LIMIT 1").first<{id:string;created_at:string}>();
  if (!job) return "idle";
  let published: {id?:string} | undefined;
  try {
    const url = new URL("/publication.json",env.WEB_ORIGIN);
    url.searchParams.set("check",id());
    const response = await fetch(url,{cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(8000)});
    if (response.ok) published = await response.json();
  } catch { /* A failed poll cannot promote the candidate. */ }
  const status = published?.id === job.id ? "SUCCEEDED" : Date.now() - Date.parse(job.created_at) > 30*60*1000 ? "FAILED" : null;
  if (!status) return "deploying";
  const update = env.DB.prepare("UPDATE publication_jobs SET status=?,updated_at=?,message=? WHERE id=? AND status IN ('PENDING','DEPLOYING')").bind(status,now(),status === "FAILED" ? "Deployment was not observed before the deadline." : null,job.id);
  const record = env.DB.prepare("INSERT INTO audit_logs VALUES (?,?,?,?,?,?)").bind(id(),actor,"reconcile","publications",job.id,now());
  await env.DB.batch([update,record]);
  return status;
}

export async function saveBootstrapSnapshot(env: Env) {
  return snapshot(env);
}
