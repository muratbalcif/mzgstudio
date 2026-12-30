import { Hono } from "hono";
import { z } from "zod";
import { canOperate } from "@mzg/shared";
import { id, now, type Env } from "./env";
import { inspectImage } from "./media";
import { product, type ProductInput } from "@mzg/validation";
import { activeSnapshot, publish } from "./publication";
import { audit, list, mutate, productRows, unpack, type Api } from "./repository";
import type { Actor } from "./security";

const google="https://play.google.com";
const appleArtist=6821360796;
const listing=z.object({store:z.enum(["googlePlay","appStore"]), externalId:z.string().regex(/^[0-9a-z._]+$/i), name:z.string().min(1), description:z.string(), url:z.url({protocol:/^https$/}), version:z.string().optional(), icon:z.string().optional(), screenshots:z.array(z.string()).optional(), summary:z.string().optional(), category:z.enum(["apps","games"]).optional(), bundleId:z.string().optional()});
type Listing=z.infer<typeof listing>;

async function fetchStore(url:string){
  // Workers reject redirect:"error"; "manual" leaves a redirect as a non-ok response.
  const response=await fetch(url,{redirect:"manual",signal:AbortSignal.timeout(10000)});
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

const entities:Record<string,string>={amp:"&",lt:"<",gt:">",quot:'"',"#39":"'",nbsp:" "};
const decode=(value:string)=>value.replace(/&(amp|lt|gt|quot|#39|nbsp);/g,(_,name:string)=>entities[name]).trim();

async function playListing(externalId:string,language:"tr"|"en"="tr"):Promise<Listing>{
  const url=`${google}/store/apps/details?id=${encodeURIComponent(externalId)}&hl=${language}&gl=TR`;
  let app:Record<string,unknown>|undefined, current="", about="", canonical="";
  const screenshots:string[]=[];
  const page=await fetchStore(url);
  await new HTMLRewriter()
    .on('link[rel="canonical"]',{element(el){canonical=decode(el.getAttribute("href") ?? "");}})
    .on('script[type="application/ld+json"]',{
      element(){current="";},text(chunk){current+=chunk.text;if(chunk.lastInTextNode){try{const v=JSON.parse(current);if(v["@type"]==="SoftwareApplication") app=v;}catch{/* unrelated block */}}},
    })
    .on('[data-g-id="description"] br',{element(){about+="\n";}})
    .on('[data-g-id="description"]',{text(chunk){about+=chunk.text;}})
    .on('img',{element(el){const alt=el.getAttribute("alt") ?? "", src=el.getAttribute("src");if(src && /screenshot|ekran görüntüsü/i.test(alt)) screenshots.push(src.replace(/=w\d+-h\d+.*$/,"=w840-h1200"));}})
    .transform(page).text();
  const identity=app?.author as {name?:string}|undefined;
  if(!app || identity?.name!=="MZG Labs" || new URL(canonical).searchParams.get("id")!==externalId) throw new Error("STORE_IDENTITY_MISMATCH");
  return listing.parse({store:"googlePlay",externalId,name:app.name,description:decode(about)||app.description,summary:app.description,category:String(app.applicationCategory).startsWith("GAME")?"games":"apps",url:`${google}/store/apps/details?id=${encodeURIComponent(externalId)}`,icon:app.image,screenshots:[...new Set(screenshots)].slice(0,4)});
}

const appleEntry=z.object({wrapperType:z.literal("software"),artistId:z.literal(appleArtist),trackId:z.number(),trackName:z.string(),trackViewUrl:z.url(),description:z.string(),version:z.string().optional(),artworkUrl512:z.string().optional(),screenshotUrls:z.array(z.string()).optional(),bundleId:z.string().optional(),genreIds:z.array(z.string()).optional()});
async function appleListings(language:"tr_tr"|"en_us"="tr_tr"){
  const r=await fetchStore(`https://itunes.apple.com/lookup?id=${appleArtist}&entity=software&country=tr&lang=${language}`);
  const value=await r.json<{results?:unknown[]}>();
  const result:Listing[]=[];
  for(const entry of value.results ?? []){
    const parsed=appleEntry.safeParse(entry);
    if(!parsed.success) continue;
    const v=parsed.data;
    if(new URL(v.trackViewUrl).origin!=="https://apps.apple.com" || !new URL(v.trackViewUrl).pathname.endsWith(`/id${v.trackId}`)) continue;
    result.push(listing.parse({store:"appStore",externalId:String(v.trackId),name:v.trackName,description:v.description,url:v.trackViewUrl,version:v.version,icon:v.artworkUrl512,screenshots:v.screenshotUrls,bundleId:v.bundleId,category:v.genreIds?.includes("6014")?"games":"apps"}));
  }
  if(!result.length) throw new Error("DISCOVERY_EMPTY");
  return result;
}

export const storeRoutes=new Hono<Api>();
storeRoutes.get("/",async(c)=>{
  const [from,to,status]=["from","to","status"].map((name)=>c.req.query(name) ?? "");
  return c.json({
  items:(await list(c.env.DB,"SELECT * FROM store_sync_jobs WHERE (?='' OR substr(created_at,1,10)>=?) AND (?='' OR substr(created_at,1,10)<=?) AND (?='' OR status=?) ORDER BY created_at DESC LIMIT 40",from,from,to,to,status,status)).map((row)=>({...row,payload:JSON.parse(String(row.payload))})),
  listings:(await list(c.env.DB,"SELECT id,product_id,store,external_id,updated_at FROM store_listings ORDER BY store,external_id")),
  });
});
const reason=(error:unknown)=>error instanceof Error ? error.message : String(error);
const plain=(value:string)=>value.toLocaleLowerCase("tr").replaceAll("ı","i").normalize("NFKD").replace(/\p{M}/gu,"");
// Store titles carry a tagline ("Reflex Rush : Brain & Speed"); only the part before it names the app.
const nameKey=(value:string)=>plain(value.split(/\s*[:|–—]\s*|\s-\s/)[0]).replace(/[^\p{L}\p{N}]/gu,"");
const slugify=(value:string)=>plain(value).replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,80);
const short=(value:Listing)=>(value.summary || value.description.split("\n").find((line)=>line.trim()) || value.name).trim().slice(0,300);

/** Links a newly found store app to its product, creating the product when there is none, and marks it published. */
async function addListing(env:Env, actor:Actor, tr:Listing, en:Listing) {
  const db=env.DB, store=tr.store;
  const rows=(await list(db,"SELECT * FROM products WHERE deleted_at IS NULL")).map(unpack);
  const links=(row:typeof rows[number])=>(row.payload.storeLinks ?? {}) as ProductInput["storeLinks"];
  const linkId=(url?:string)=>url && (new URL(url).searchParams.get("id") ?? /\/id(\d+)/.exec(url)?.[1]);
  const names=new Set([nameKey(tr.name),nameKey(en.name)]);
  const exact=rows.filter((row)=>linkId(links(row)[store])===tr.externalId || (tr.bundleId && linkId(links(row).googlePlay)===tr.bundleId));
  const matches=exact.length ? exact : rows.filter((row)=>!links(row)[store] && names.has(nameKey(String((row as Record<string,unknown>).name))));
  if(matches.length>1) throw new Error("AMBIGUOUS_PRODUCT");
  const current=matches[0] as (Record<string,unknown>&{payload:Record<string,unknown>})|undefined;
  // Archiving is a deliberate removal, so a scan must not bring the app back.
  if(current?.status==="ARCHIVED") throw new Error("PRODUCT_ARCHIVED");

  const productId=current ? String(current.id) : id();
  let base:ProductInput;
  if(current) base=product.parse(current.payload);
  else {
    const title=en.name.split(/\s*[:|–—]\s*|\s-\s/)[0].trim() || en.name;
    const wanted=slugify(title), taken=await db.prepare("SELECT 1 FROM products WHERE slug=?").bind(wanted).first();
    base=product.parse({
      slug:wanted && !taken ? wanted : slugify(`${store==="googlePlay"?"android":"ios"}-${tr.externalId}`), name:title.slice(0,200),
      category:tr.category ?? "apps", status:"PUBLISHED", featured:false,
      displayOrder:Math.min(1_000_000,Math.max(0,...rows.map((row)=>Number((row as Record<string,unknown>).display_order)))+10),
      description:{en:short(en),tr:short(tr)}, longDescription:{en:en.description.slice(0,20_000),tr:tr.description.slice(0,20_000)},
      features:{en:[],tr:[]}, platforms:[], storeLinks:{}, version:tr.version,
    });
  }
  const assets:Awaited<ReturnType<typeof stageAsset>>[]=[];
  const warnings:string[]=[];
  // A missing picture must not keep the app off the site.
  const stage=async(url:string,alt:string)=>{
    try { const asset=await stageAsset(env,store,base.slug,url,alt); assets.push(asset); return asset.id; }
    catch(error){ warnings.push(`${tr.name}: ${reason(error)}`); }
  };
  const icon=base.iconAsset ?? (tr.icon ? await stage(tr.icon,base.name) : undefined);
  const existing=current?.payload.screenshots;
  const needsShots=!base.screenshotAssets.length && !(Array.isArray(existing) && existing.length);
  const shots=needsShots ? (await Promise.all((tr.screenshots ?? []).slice(0,4).map((url,index)=>stage(url,`${base.name} ${index+1}`)))).filter((value)=>value!==undefined) : base.screenshotAssets;
  try {
    const value=product.parse({...base,status:"PUBLISHED",iconAsset:icon,screenshotAssets:shots,
      storeLinks:{...base.storeLinks,[store]:base.storeLinks[store] ?? tr.url},
      platforms:[...new Set([...base.platforms,store==="googlePlay"?"android":"ios"])]});
    await db.batch([
      ...assets.map(({insert})=>insert),
      ...productRows(db,productId,value,current?.payload,!current),
      db.prepare("INSERT INTO store_listings VALUES (?,?,?,?,?,?) ON CONFLICT(store,external_id) DO UPDATE SET product_id=excluded.product_id,payload=excluded.payload,updated_at=excluded.updated_at").bind(id(),productId,store,tr.externalId,JSON.stringify(tr),now()),
      audit(db,actor,current?"store-link":"store-create","products",productId),
    ]);
    return {added:{name:value.name,slug:value.slug,store,created:!current},warnings};
  } catch(error) {
    if(assets.length) await env.MEDIA.delete(assets.map(({key})=>key));
    throw error;
  }
}

/** With an actor (a manual scan) new apps are also added and published; a scheduled scan only records what it found. */
export async function runStoreSync(env:Env, job:string, actor?:Actor) {
  const [play,apple]=await Promise.allSettled([discoverPlay().then(async(ids)=>({ids,pages:await Promise.allSettled(ids.map((value)=>playListing(value)))})),appleListings()]);
  const results:Listing[]=[], errors:string[]=[];
  if(play.status==="fulfilled") for(const [index,result] of play.value.pages.entries()) { if(result.status==="fulfilled") results.push(result.value); else errors.push(`Google Play ${play.value.ids[index]}: ${reason(result.reason)}`); }
  else errors.push(`Google Play: ${reason(play.reason)}`);
  if(apple.status==="fulfilled") results.push(...apple.value); else errors.push(`App Store: ${reason(apple.reason)}`);
  const added:Awaited<ReturnType<typeof addListing>>["added"][]=[];
  let publication:Awaited<ReturnType<typeof publish>>|undefined;
  if(actor && results.length) try {
    const linked=new Set((await list(env.DB,"SELECT store,external_id FROM store_listings WHERE product_id IS NOT NULL")).map((row)=>`${row.store}:${row.external_id}`));
    const fresh=results.filter((item)=>!linked.has(`${item.store}:${item.externalId}`));
    const appleEn=fresh.some((item)=>item.store==="appStore") ? await appleListings("en_us").catch(()=>[]) : [];
    // One at a time: the App Store entry must see the product its Google Play twin just created.
    for(const item of fresh) try {
      const en=item.store==="googlePlay" ? await playListing(item.externalId,"en") : appleEn.find((value)=>value.externalId===item.externalId) ?? item;
      const result=await addListing(env,actor,item,en);
      added.push(result.added);errors.push(...result.warnings);
    } catch(error) { errors.push(`${item.name}: ${reason(error)}`); }
    // Includes apps added by an earlier scan whose publication did not go live.
    const live=new Set((await activeSnapshot(env))?.products.map((row)=>String(row.slug)));
    const waiting=(await list(env.DB,"SELECT DISTINCT p.slug FROM products p JOIN store_listings s ON s.product_id=p.id WHERE p.status='PUBLISHED' AND p.deleted_at IS NULL")).map((row)=>String(row.slug)).filter((value)=>!live.has(value));
    const slugs=new Set([...added.map((item)=>item.slug),...waiting]);
    if(slugs.size) publication=await publish(env,actor,slugs).catch((error)=>({error:/UNIQUE constraint/i.test(reason(error))?"PUBLICATION_IN_PROGRESS":reason(error)}));
    if(publication?.error==="NO_CHANGES") publication=undefined;
  } catch(error) { errors.push(reason(error)); }
  if(publication?.error) errors.push(publication.error);
  await env.DB.prepare("UPDATE store_sync_jobs SET status=?,payload=?,updated_at=? WHERE id=? AND status='RUNNING'").bind(results.length ? errors.length?"PARTIAL":"READY":"FAILED",JSON.stringify({results,failed:errors.length,errors,added,publication}),now(),job).run();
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
  c.executionCtx.waitUntil(runStoreSync(c.env,job,c.get("actor")));
  return c.json({id:job},202);
});
async function stageAsset(env:Env, store:Listing["store"], productSlug:string, remote:string, alt:string) {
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
  await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:mime}});
  return {id:assetId,key,insert:env.DB.prepare("INSERT INTO media_assets VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL)").bind(assetId,key,alt,mime,size,image.width,image.height,JSON.stringify({en:alt,tr:alt}),productSlug,time,time)};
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
    const icon=input.importMedia && preview.icon ? await stageAsset(c.env,input.store,manual.slug,preview.icon,preview.name) : undefined;
    if(icon)assets.push(icon);
    const screenshots=[];
    if(input.importMedia)for(const [index,url] of (preview.screenshots ?? []).slice(0,4).entries()){
      const asset=await stageAsset(c.env,input.store,manual.slug,url,`${preview.name} ${index+1}`);assets.push(asset);screenshots.push(asset.id);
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
