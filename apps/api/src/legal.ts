import { Hono } from "hono";
import { legal } from "@mzg/validation";
import { canOperate } from "@mzg/shared";
import { id, now } from "./env";
import { list, mutate, type Api } from "./repository";

export const legalRoutes = new Hono<Api>();
legalRoutes.get("/",async (c) => c.json({items: await list(c.env.DB, "SELECT d.*,p.name FROM legal_documents d JOIN products p ON p.id=d.product_id ORDER BY p.name,d.kind")}));
legalRoutes.get("/:id",async (c) => c.json({items:(await list(c.env.DB,"SELECT * FROM legal_document_versions WHERE document_id=? ORDER BY version DESC",c.req.param("id"))).map((item)=>({...item,payload:JSON.parse(String(item.payload))}))}));
legalRoutes.post("/",async (c)=>{
  const value = legal.parse(await c.req.json());
  if (value.publish && !canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const db=c.env.DB, time=now(), document=id(), version=id();
  const existing=await db.prepare("SELECT id FROM legal_documents WHERE product_id=? AND kind=?").bind(value.productId,value.kind).first<{id:string}>();
  const doc=existing?.id ?? document;
  const payload={...value,body:[value.body],updated:time.slice(0,10)};
  await mutate(c,"legal","create-version",doc,[
    db.prepare("INSERT INTO legal_documents(id,product_id,kind,created_at,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(product_id,kind) DO NOTHING").bind(doc,value.productId,value.kind,time,time),
    db.prepare("INSERT INTO legal_document_versions SELECT ?,id,(SELECT coalesce(max(version),0)+1 FROM legal_document_versions WHERE document_id=legal_documents.id),?,?,? FROM legal_documents WHERE product_id=? AND kind=?")
      .bind(version,JSON.stringify(payload),value.effective ?? null,time,value.productId,value.kind),
    ...(value.publish ? [db.prepare("UPDATE legal_documents SET published_version_id=?,updated_at=? WHERE product_id=? AND kind=?").bind(version,time,value.productId,value.kind)] : []),
  ]);
  return c.json({id:doc,version},201);
});
legalRoutes.post("/:id/publish/:version",async (c)=>{
  if (!canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const doc=c.req.param("id"), version=c.req.param("version");
  const exists=await c.env.DB.prepare("SELECT id FROM legal_document_versions WHERE id=? AND document_id=?").bind(version,doc).first();
  if (!exists) return c.json({error:"NOT_FOUND"},404);
  await mutate(c,"legal","publish-version",doc,[c.env.DB.prepare("UPDATE legal_documents SET published_version_id=?,updated_at=? WHERE id=?").bind(version,now(),doc)]);
  return c.json({ok:true});
});
