import { Hono } from "hono";
import { imageSize } from "image-size";
import { z } from "zod";
import { localized, slug } from "@mzg/validation";
import { id, now } from "./env";
import { list, mutate, pagination, type Api } from "./repository";

const extensions = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" } as const;
const altSchema = localized(z.string().max(250));
export const mediaRoutes = new Hono<Api>();
mediaRoutes.get("/", async (c) => {
  const { q,limit,offset }=pagination(c);
  return c.json({items: (await list(c.env.DB,"SELECT * FROM media_assets WHERE deleted_at IS NULL AND (?='' OR instr(lower(name),?)>0 OR instr(folder,?)>0) ORDER BY created_at DESC LIMIT ? OFFSET ?",q,q,q,limit,offset)).map((m)=>({...m,alt:JSON.parse(String(m.alt))})), usage:(await list(c.env.DB,"SELECT count(*) count,coalesce(sum(bytes),0) bytes FROM media_assets WHERE deleted_at IS NULL"))[0]});
});
export function inspectImage(bytes: Uint8Array, claimed: string) {
  const result=imageSize(bytes);
  if (!result.type || !(result.type in extensions)) throw new Error("INVALID_MEDIA");
  const mime=extensions[result.type as keyof typeof extensions];
  if (mime!==claimed || result.width<1 || result.height<1 || result.width*result.height>16_000_000) throw new Error("INVALID_MEDIA");
  return { mime,width:result.width,height:result.height, extension:result.type };
}
mediaRoutes.post("/",async(c)=>{
  const length=Number(c.req.header("content-length"));
  if(Number.isFinite(length) && length>5_350_000) return c.json({error:"FILE_TOO_LARGE"},413);
  const form=await c.req.formData(), file=form.get("file");
  if (!(file instanceof File) || file.size===0 || file.size>5_242_880) return c.json({error:"INVALID_MEDIA"},422);
  const folder=slug.parse(form.get("folder") || "general");
  const alt=altSchema.parse({ en:form.get("en") ?? "",tr:form.get("tr") ?? "" });
  const bytes=await file.arrayBuffer();
  let shape:ReturnType<typeof inspectImage>;
  try { shape=inspectImage(new Uint8Array(bytes),file.type); } catch { return c.json({error:"INVALID_MEDIA"},422); }
  const mediaId=id(), time=now(), key=`${folder}/${mediaId}.${shape.extension}`;
  await c.env.MEDIA.put(key,bytes,{httpMetadata:{contentType:shape.mime}});
  try {
    await mutate(c,"media","upload",mediaId,[c.env.DB.prepare("INSERT INTO media_assets VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL)")
      .bind(mediaId,key,file.name.slice(0,200),shape.mime,file.size,shape.width,shape.height,JSON.stringify(alt),folder,time,time)]);
  } catch(error) { await c.env.MEDIA.delete(key); throw error; }
  return c.json({id:mediaId},201);
});
mediaRoutes.get("/:id/file",async(c)=>{
  const row=await c.env.DB.prepare("SELECT object_key,mime FROM media_assets WHERE id=? AND deleted_at IS NULL").bind(c.req.param("id")).first<{object_key:string;mime:string}>();
  if(!row) return c.json({error:"NOT_FOUND"},404);
  const file=await c.env.MEDIA.get(row.object_key);
  return file ? c.body(file.body,200,{"Content-Type":row.mime,"Cache-Control":"private, no-store"}) : c.json({error:"NOT_FOUND"},404);
});
mediaRoutes.put("/:id",async(c)=>{
  const {id:asset}=c.req.param(), alt=altSchema.parse(await c.req.json());
  await mutate(c,"media","update",asset,[c.env.DB.prepare("UPDATE media_assets SET alt=?,updated_at=? WHERE id=? AND deleted_at IS NULL").bind(JSON.stringify(alt),now(),asset)]);
  return c.json({ok:true});
});
mediaRoutes.delete("/:id",async(c)=>{
  const asset=c.req.param("id"), db=c.env.DB;
  const row=await db.prepare("SELECT object_key FROM media_assets WHERE id=? AND deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM product_media WHERE asset_id=?) AND NOT EXISTS(SELECT 1 FROM publication_jobs j,json_each(j.snapshot,'$.media') m WHERE json_extract(m.value,'$.id')=?)").bind(asset,asset,asset).first<{object_key:string}>();
  if(!row) return c.json({error:"REFERENCED_OR_MISSING"},409);
  await mutate(c,"media","delete",asset,[db.prepare("UPDATE media_assets SET deleted_at=? WHERE id=? AND NOT EXISTS(SELECT 1 FROM product_media WHERE asset_id=?) AND NOT EXISTS(SELECT 1 FROM publication_jobs j,json_each(j.snapshot,'$.media') m WHERE json_extract(m.value,'$.id')=?)").bind(now(),asset,asset,asset)]);
  // Retain the object until scheduled storage cleanup confirms the soft deletion.
  return c.json({ok:true});
});
