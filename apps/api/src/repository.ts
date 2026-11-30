import { id, now, type Env } from "./env";
import type { Actor } from "./security";
import type { ProductInput } from "@mzg/validation";
import type { Context } from "hono";

export type Variables = { actor: Actor };
export type Api = { Bindings: Env; Variables: Variables };
export type C = Context<Api>;
export type Row = Record<string, unknown>;

export async function list(db: D1Database, query: string, ...args: (string | number | null)[]) {
  const { results } = await db.prepare(query).bind(...args).all<Row>();
  return results;
}

export function audit(db: D1Database, actor: Actor, action: string, resource: string, target: string | null) {
  return db.prepare("INSERT INTO audit_logs VALUES (?,?,?,?,?,?)").bind(id(), actor.id, action, resource, target, now());
}

export async function mutate(c: C, resource: string, action: string, target: string, changes: D1PreparedStatement[]) {
  await c.env.DB.batch([...changes, audit(c.env.DB, c.get("actor"), action, resource, target)]);
}

export function productRows(db: D1Database, productId: string, value: ProductInput, existingPayload: Row = {}, create = false) {
  const time = now();
  const payload = JSON.stringify({ ...existingPayload, ...value });
  const fields = [value.slug, value.name, value.category, value.status, value.displayOrder, Number(value.featured), payload];
  const statements = [
    create
      ? db.prepare("INSERT INTO products(id,slug,name,category,status,display_order,featured,payload,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)").bind(productId, ...fields, time, time)
      : db.prepare("UPDATE products SET slug=?,name=?,category=?,status=?,display_order=?,featured=?,payload=?,updated_at=? WHERE id=?").bind(...fields, time, productId),
    db.prepare("DELETE FROM product_translations WHERE product_id=?").bind(productId),
    db.prepare("DELETE FROM product_features WHERE product_id=?").bind(productId),
    db.prepare("DELETE FROM product_media WHERE product_id=?").bind(productId),
  ];
  for (const locale of ["en", "tr"] as const) {
    statements.push(db.prepare("INSERT INTO product_translations VALUES (?,?,?,?)").bind(productId, locale, value.description[locale], value.longDescription?.[locale] ?? null));
    for (const [index, feature] of value.features[locale].entries()) statements.push(db.prepare("INSERT INTO product_features VALUES (?,?,?,?)").bind(productId, locale, index, feature));
  }
  for (const [kind, assets] of [["icon", [value.iconAsset]], ["cover", [value.coverAsset]], ["screenshot", value.screenshotAssets]] as const) {
    for (const [index, asset] of assets.entries()) {
      if (asset) statements.push(db.prepare("INSERT INTO product_media VALUES (?,(SELECT id FROM media_assets WHERE id=? AND deleted_at IS NULL),?,?)").bind(productId, asset, kind, index));
    }
  }
  return statements;
}

export function pagination(c: C) {
  const raw = Number(c.req.query("page"));
  const page = Number.isSafeInteger(raw) && raw > 0 ? Math.min(raw, 10000) : 1;
  const limit = Math.min(100, Math.max(1, Number.parseInt(c.req.query("limit") ?? "30", 10) || 30));
  const q = (c.req.query("q") ?? "").trim().slice(0, 150).toLowerCase();
  return { page, limit, offset: (page - 1) * limit, q };
}

export function unpack(row: Row) {
  return { ...row, payload: JSON.parse(String(row.payload)) as Row };
}
