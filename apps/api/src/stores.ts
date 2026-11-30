import { Hono } from "hono";
import { z } from "zod";
import { canOperate } from "@mzg/shared";
import { id, now } from "./env";
import { list, mutate, type Api } from "./repository";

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
storeRoutes.post("/sync",async(c)=>{
  if(!canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const job=id(), start=now(), env=c.env;
  const previous=await env.DB.prepare("SELECT id FROM store_sync_jobs WHERE status='RUNNING' AND created_at>? LIMIT 1").bind(new Date(Date.now()-10*60*1000).toISOString()).first();
  if(previous) return c.json({error:"SYNC_IN_PROGRESS"},409);
  await mutate(c,"stores","sync",job,[env.DB.prepare("INSERT INTO store_sync_jobs VALUES (?,'RUNNING','{}',?,?)").bind(job,start,start)]);
  c.executionCtx.waitUntil((async()=>{
    const [play,apple]=await Promise.allSettled([discoverPlay().then(async(ids)=>Promise.allSettled(ids.map(playListing))),appleListings()]);
    const results:Listing[]=[];
    let failed=0;
    if(play.status==="fulfilled") for(const result of play.value) { if(result.status==="fulfilled") results.push(result.value); else failed++; }
    else failed++;
    if(apple.status==="fulfilled") results.push(...apple.value); else failed++;
    await env.DB.prepare("UPDATE store_sync_jobs SET status=?,payload=?,updated_at=? WHERE id=?").bind(results.length ? failed?"PARTIAL":"READY":"FAILED",JSON.stringify({results,failed}),now(),job).run();
  })());
  return c.json({id:job},202);
});
storeRoutes.post("/:id/apply",async(c)=>{
  if(!canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const input=z.object({store:z.enum(["googlePlay","appStore"]),externalId:z.string(),productId:z.uuid(),applyUrl:z.boolean().default(false)}).parse(await c.req.json());
  const job=c.req.param("id"), db=c.env.DB;
  const row=await db.prepare("SELECT payload FROM store_sync_jobs WHERE id=? AND status IN ('READY','PARTIAL')").bind(job).first<{payload:string}>();
  const preview=row && z.array(listing).parse(JSON.parse(row.payload).results).find((v)=>v.store===input.store&&v.externalId===input.externalId);
  const product=await db.prepare("SELECT id FROM products WHERE id=? AND deleted_at IS NULL").bind(input.productId).first();
  if(!preview || !product) return c.json({error:"NOT_FOUND"},404);
  const linked=await db.prepare("SELECT product_id FROM store_listings WHERE store=? AND external_id=?").bind(input.store,input.externalId).first<{product_id:string|null}>();
  if(linked?.product_id && linked.product_id!==input.productId) return c.json({error:"ALREADY_LINKED"},409);
  await mutate(c,"stores","apply",job,[
    db.prepare("INSERT INTO store_listings VALUES (?,?,?,?,?,?) ON CONFLICT(store,external_id) DO UPDATE SET product_id=excluded.product_id,payload=excluded.payload,updated_at=excluded.updated_at WHERE store_listings.product_id IS NULL OR store_listings.product_id=excluded.product_id").bind(id(),input.productId,input.store,input.externalId,JSON.stringify(preview),now()),
    ...(input.applyUrl?[db.prepare("UPDATE products SET payload=json_set(payload,?,?),updated_at=? WHERE id=?").bind(`$.storeLinks.${input.store}`,preview.url,now(),input.productId)]:[]),
  ]);
  return c.json({ok:true});
});
