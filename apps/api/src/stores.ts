import { Hono } from "hono";
import { z } from "zod";
import { canOperate } from "@mzg/shared";
import { id, now, type Env } from "./env";
import { inspectImage } from "./media";
import { product } from "@mzg/validation";
import { list, mutate, productRows, unpack, type Api, type C } from "./repository";

const google="https://play.google.com";
const appleArtist=6821360796;
const listing=z.object({store:z.enum(["googlePlay","appStore"]), externalId:z.string().regex(/^[0-9a-z._]+$/i), name:z.string().min(1), description:z.string(), url:z.url({protocol:/^https$/}), version:z.string().optional(), icon:z.string().optional(), screenshots:z.array(z.string()).optional()});
type Listing=z.infer<typeof listing>;

async function fetchStore(url:string){
  const response=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error(`STORE_HTTP_${response.status}`);
  return response;
}

export async function discoverPlay(){
  const ids=new Set<string>();
  const page=await fetchStore(`${google}/store/apps/developer?id=MZG+Labs&hl=tr`);
  await new HTMLRewriter().on('a[href^="/store/apps/details"]',{element(el){
    const href=el.getAttribute("href");
    const appId=href && new URL(href,google).searchParams.get("id");
    if(appId && /^[a-z0-9_]+(?:\.[a-z0-9_]+)+$/i.test(appId)) ids.add(appId);
  }}).transform(page).text();
  if(!ids.size) throw new Error("DISCOVERY_EMPTY");
  return [...ids].slice(0,25);
}

async function playListing(externalId:string):Promise<Listing>{
  const url=`${google}/store/apps/details?id=${encodeURIComponent(externalId)}&hl=tr&gl=TR`;
  let app:Record<string,unknown>|undefined, current="", about="", canonical="";
  const screenshots:string[]=[];
  const page=await fetchStore(url);
  await new HTMLRewriter()
    .on('link[rel="canonical"]',{element(el){canonical=el.getAttribute("href") ?? "";}})
    .on('script[type="application/ld+json"]',{
      element(){current="";},text(chunk){current+=chunk.text;if(chunk.lastInTextNode){try{const v=JSON.parse(current);if(v["@type"]==="SoftwareApplication") app=v;}catch{/* unrelated block */}}},
    })
    .on('[data-g-id="description"]',{text(chunk){about+=chunk.text;}})
    .on('img',{element(el){const alt=el.getAttribute("alt") ?? "", src=el.getAttribute("src");if(src && /screenshot|ekran görüntüsü/i.test(alt)) screenshots.push(src);}})
    .transform(page).text();
  const identity=app?.author as {name?:string}|undefined;
  if(!app || identity?.name!=="MZG Labs" || new URL(canonical).searchParams.get("id")!==externalId) throw new Error("STORE_IDENTITY_MISMATCH");
  return listing.parse({store:"googlePlay",externalId,name:app.name,description:about||app.description,url,icon:app.image,screenshots:[...new Set(screenshots)].slice(0,4)});
}

const appleEntry=z.object({wrapperType:z.literal("software"),artistId:z.literal(appleArtist),trackId:z.number(),trackName:z.string(),trackViewUrl:z.url(),description:z.string(),version:z.string().optional(),artworkUrl512:z.string().optional(),screenshotUrls:z.array(z.string()).optional()});
async function appleListings(){
  const r=await fetchStore(`https://itunes.apple.com/lookup?id=${appleArtist}&entity=software&country=tr`);
  const value=await r.json<{results?:unknown[]}>();
  const result:Listing[]=[];
  for(const entry of value.results ?? []){
    const parsed=appleEntry.safeParse(entry);
    if(!parsed.success) continue;
    const v=parsed.data;
    if(new URL(v.trackViewUrl).origin!=="https://apps.apple.com" || !new URL(v.trackViewUrl).pathname.endsWith(`/id${v.trackId}`)) continue;
    result.push(listing.parse({store:"appStore",externalId:String(v.trackId),name:v.trackName,description:v.description,url:v.trackViewUrl,version:v.version,icon:v.artworkUrl512,screenshots:v.screenshotUrls}));
  }
  if(!result.length) throw new Error("DISCOVERY_EMPTY");
  return result;
}

export const storeRoutes=new Hono<Api>();
storeRoutes.get("/",async(c)=>c.json({
  items:(await list(c.env.DB,"SELECT * FROM store_sync_jobs ORDER BY created_at DESC LIMIT 40")).map((row)=>({...row,payload:JSON.parse(String(row.payload))})),
  listings:(await list(c.env.DB,"SELECT id,product_id,store,external_id,updated_at FROM store_listings ORDER BY store,external_id")),
}));
export async function runStoreSync(env:Env, job:string) {
  const [play,apple]=await Promise.allSettled([discoverPlay().then(async(ids)=>Promise.allSettled(ids.map(playListing))),appleListings()]);
  const results:Listing[]=[];
  let failed=0;
  if(play.status==="fulfilled") for(const result of play.value) { if(result.status==="fulfilled") results.push(result.value); else failed++; }
  else failed++;
  if(apple.status==="fulfilled") results.push(...apple.value); else failed++;
  await env.DB.prepare("UPDATE store_sync_jobs SET status=?,payload=?,updated_at=? WHERE id=? AND status='RUNNING'").bind(results.length ? failed?"PARTIAL":"READY":"FAILED",JSON.stringify({results,failed}),now(),job).run();
}

async function startSync(env:Env, actor:string|null) {
  const job=id(), time=now(), db=env.DB;
  await db.batch([
    db.prepare("UPDATE store_sync_jobs SET status='FAILED',updated_at=? WHERE status='RUNNING' AND created_at<?").bind(time,new Date(Date.now()-10*60*1000).toISOString()),
    db.prepare("INSERT INTO store_sync_jobs SELECT ?,'RUNNING','{}',?,? WHERE NOT EXISTS (SELECT 1 FROM store_sync_jobs WHERE status='RUNNING')").bind(job,time,time),
    db.prepare("INSERT INTO audit_logs SELECT ?,?,'sync','stores',?,? WHERE changes()=1").bind(id(),actor,job,time),
  ]);
  const row=await db.prepare("SELECT id FROM store_sync_jobs WHERE id=?").bind(job).first();
  return row ? job : undefined;
}

export async function scheduleStoreSync(env:Env) {
  const job=await startSync(env,null);
  if(job)await runStoreSync(env,job);
}

storeRoutes.post("/sync",async(c)=>{
  if(!canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const job=await startSync(c.env,c.get("actor").id);
  if(!job) return c.json({error:"SYNC_IN_PROGRESS"},409);
  c.executionCtx.waitUntil(runStoreSync(c.env,job));
  return c.json({id:job},202);
});
async function stageAsset(c:C, store:Listing["store"], productSlug:string, remote:string, alt:string) {
  const url=new URL(remote);
  const allowed = store==="googlePlay" ? ["play-lh.googleusercontent.com","lh3.googleusercontent.com"].includes(url.hostname) : /^is\d+-ssl\.mzstatic\.com$/.test(url.hostname);
  if(url.protocol!=="https:" || !allowed || url.username || url.password || url.port) throw new Error("INVALID_STORE_ASSET");
  const response=await fetchStore(url.href);
  const mime=response.headers.get("content-type")?.split(";")[0] ?? "";
  const reader=response.body?.getReader();
  if(!reader) throw new Error("INVALID_STORE_ASSET");
  const chunks:Uint8Array[]=[];
  let size=0;
  try {
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>5_242_880)throw new Error("STORE_ASSET_TOO_LARGE");
      chunks.push(value);
    }
  } finally { await reader.cancel(); }
  const bytes=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  const image=inspectImage(bytes,mime);
  const assetId=id(), time=now(), key=`${productSlug}/${assetId}.${image.extension}`;
  await c.env.MEDIA.put(key,bytes,{httpMetadata:{contentType:mime}});
  return {id:assetId,key,insert:c.env.DB.prepare("INSERT INTO media_assets VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL)").bind(assetId,key,alt,mime,size,image.width,image.height,JSON.stringify({en:alt,tr:alt}),productSlug,time,time)};
}

storeRoutes.post("/:id/apply",async(c)=>{
  if(!canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const input=z.object({store:z.enum(["googlePlay","appStore"]),externalId:z.string(),productId:z.uuid(),applyUrl:z.boolean().default(false),importMedia:z.boolean().default(false)}).parse(await c.req.json());
  const job=c.req.param("id"), db=c.env.DB;
  const row=await db.prepare("SELECT payload FROM store_sync_jobs WHERE id=? AND status IN ('READY','PARTIAL')").bind(job).first<{payload:string}>();
  const preview=row && z.array(listing).parse(JSON.parse(row.payload).results).find((v)=>v.store===input.store&&v.externalId===input.externalId);
  const current=await db.prepare("SELECT * FROM products WHERE id=? AND deleted_at IS NULL").bind(input.productId).first();
  if(!preview || !current) return c.json({error:"NOT_FOUND"},404);
  const linked=await db.prepare("SELECT product_id FROM store_listings WHERE store=? AND external_id=?").bind(input.store,input.externalId).first<{product_id:string|null}>();
  if(linked?.product_id && linked.product_id!==input.productId) return c.json({error:"ALREADY_LINKED"},409);
  const assets:Awaited<ReturnType<typeof stageAsset>>[]=[];
  try {
    const previous=unpack(current).payload;
    const manual=product.parse(previous);
    const icon=input.importMedia && preview.icon ? await stageAsset(c,input.store,manual.slug,preview.icon,preview.name) : undefined;
    if(icon)assets.push(icon);
    const screenshots=[];
    if(input.importMedia)for(const [index,url] of (preview.screenshots ?? []).slice(0,4).entries()){
      const asset=await stageAsset(c,input.store,manual.slug,url,`${preview.name} ${index+1}`);assets.push(asset);screenshots.push(asset.id);
    }
    const value=product.parse({
      ...manual,
      storeLinks:input.applyUrl?{...manual.storeLinks,[input.store]:preview.url}:manual.storeLinks,
      platforms:input.applyUrl?[...new Set([...manual.platforms,input.store==="googlePlay"?"android":"ios"])]:manual.platforms,
      iconAsset:icon?.id ?? manual.iconAsset,
      screenshotAssets:[...manual.screenshotAssets,...screenshots].slice(0,12),
    });
    await mutate(c,"stores","apply",job,[
      ...assets.map(({insert})=>insert),
      db.prepare("INSERT INTO store_listings VALUES (?,?,?,?,?,?) ON CONFLICT(store,external_id) DO UPDATE SET product_id=excluded.product_id,payload=excluded.payload,updated_at=excluded.updated_at").bind(id(),input.productId,input.store,input.externalId,JSON.stringify(preview),now()),
      ...(input.applyUrl||input.importMedia?productRows(db,input.productId,value,previous):[]),
    ]);
  } catch(error){
    if(assets.length) await c.env.MEDIA.delete(assets.map(({key})=>key));
    throw error;
  }
  return c.json({ok:true});
});
