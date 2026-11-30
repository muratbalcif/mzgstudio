import { Hono } from "hono";
import { z } from "zod";
import { product, product as productSchema, uuid } from "@mzg/validation";
import { canOperate } from "@mzg/shared";
import { id, now } from "./env";
import { list, mutate, pagination, productRows, unpack, type Api } from "./repository";

export const productRoutes = new Hono<Api>();
productRoutes.get("/", async (c) => {
  const { page, limit, offset, q } = pagination(c);
  const category = c.req.query("category") ?? "";
  const status = c.req.query("status") ?? "";
  const sort = c.req.query("sort") === "name" ? "name COLLATE NOCASE" : c.req.query("sort") === "updated" ? "updated_at DESC" : "display_order";
  const params = [category,category,status,status,q,q,q];
  const where = " WHERE deleted_at IS NULL AND (?='' OR category=?) AND (?='' OR status=?) AND (?='' OR instr(lower(name),?)>0 OR instr(slug,?)>0)";
  const [total] = await list(c.env.DB,"SELECT count(*) AS total FROM products"+where,...params);
  const items = await list(c.env.DB,`SELECT * FROM products${where} ORDER BY ${sort},id LIMIT ? OFFSET ?`,...params,limit,offset);
  return c.json({ items: items.map(unpack), total: total.total, page, limit });
});
productRoutes.get("/:id", async (c) => {
  const item = await c.env.DB.prepare("SELECT * FROM products WHERE id=? AND deleted_at IS NULL").bind(c.req.param("id")).first();
  return item ? c.json(unpack(item)) : c.json({ error: "NOT_FOUND" },404);
});
productRoutes.post("/", async (c) => {
  const value = product.parse(await c.req.json());
  if (value.status === "PUBLISHED" && !canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const productId = id();
  await mutate(c, "products", "create", productId, productRows(c.env.DB,productId,value,{},true));
  return c.json({ id: productId },201);
});
productRoutes.put("/:id", async (c) => {
  const productId = uuid.parse(c.req.param("id"));
  const value = product.parse(await c.req.json());
  const prior = await c.env.DB.prepare("SELECT * FROM products WHERE id=? AND deleted_at IS NULL").bind(productId).first();
  if (!prior) return c.json({error:"NOT_FOUND"},404);
  if ((value.status === "PUBLISHED" || prior.status === "PUBLISHED") && !canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const { storeListings, screenshots } = unpack(prior).payload;
  await mutate(c,"products","update",productId,productRows(c.env.DB,productId,value,{storeListings,screenshots}));
  return c.json({ id: productId });
});
productRoutes.post("/:id/duplicate", async (c) => {
  const row = await c.env.DB.prepare("SELECT * FROM products WHERE id=? AND deleted_at IS NULL").bind(c.req.param("id")).first();
  if (!row) return c.json({error:"NOT_FOUND"},404);
  const duplicateId = id();
  const prior = unpack(row).payload;
  const copy = productSchema.parse({ ...prior, slug: `${String(prior.slug).slice(0, 83)}-${duplicateId.slice(0, 8)}`, status:"DRAFT", featured:false, storeLinks:{} });
  await mutate(c,"products","duplicate",duplicateId,productRows(c.env.DB,duplicateId,copy,{},true));
  return c.json({id:duplicateId},201);
});
productRoutes.post("/bulk/update", async (c) => {
  if (!canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const edits = z.array(z.object({ id:uuid, status:product.shape.status.optional(), displayOrder:product.shape.displayOrder.optional() }).refine((entry) => entry.status !== undefined || entry.displayOrder !== undefined)).min(1).max(40).parse(await c.req.json());
  await mutate(c, "products", "bulk-update", edits.map((entry)=>entry.id).join(","), edits.map((entry) =>
    c.env.DB.prepare("UPDATE products SET status=coalesce(?,status),display_order=coalesce(?,display_order),payload=json_set(payload,'$.status',coalesce(?,status),'$.displayOrder',coalesce(?,display_order)),updated_at=? WHERE id=? AND deleted_at IS NULL")
      .bind(entry.status ?? null,entry.displayOrder ?? null,entry.status ?? null,entry.displayOrder ?? null,now(),entry.id)));
  return c.json({ok:true});
});
productRoutes.delete("/:id", async (c) => {
  if (!canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const productId = uuid.parse(c.req.param("id"));
  await mutate(c,"products","archive",productId,[c.env.DB.prepare("UPDATE products SET status='ARCHIVED',payload=json_set(payload,'$.status','ARCHIVED'),updated_at=? WHERE id=?").bind(now(),productId)]);
  return c.json({ok:true});
});
