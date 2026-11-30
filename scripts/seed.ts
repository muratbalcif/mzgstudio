import { createHash } from "node:crypto";
import { seedCatalog } from "../apps/web/src/data/products";
import { seedLegal } from "../apps/web/src/data/legal";
import { readFileSync } from "node:fs";

const owner = process.env.MZG_OWNER_EMAIL?.trim().toLowerCase();
if (!owner || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)) throw new Error("Set MZG_OWNER_EMAIL to the real Cloudflare Access identity.");
const quote=(v:unknown):string=>v==null ? "NULL" : typeof v==="number" ? String(v) : `'${String(v).replaceAll("'","''")}'`;
const uuid=(name:string)=>{
 const hash=createHash("sha256").update(`mzgstudio:${name}`).digest("hex");
 return `${hash.slice(0,8)}-${hash.slice(8,12)}-5${hash.slice(13,16)}-a${hash.slice(17,20)}-${hash.slice(20,32)}`;
};
const time="2026-12-01T00:00:00.000Z";
const sql:string[]=[];
function insert(table:string,values:unknown[],columns=""){
  sql.push(`INSERT INTO ${table}${columns} VALUES (${values.map(quote).join(",")}) ON CONFLICT DO NOTHING;`);
}
insert("admin_users",[uuid(`owner:${owner}`),owner,"OWNER",1,time,time]);
const items=seedCatalog.map((item)=>({...item,status:item.status==="published"?"PUBLISHED":"DRAFT",displayOrder:item.order,screenshotAssets:[]}));
for(const item of items){
 const id=uuid(item.slug);
 insert("products",[id,item.slug,item.name,item.category,item.status,item.displayOrder,Number(item.featured),JSON.stringify(item),time,time,null]);
 for(const locale of ["tr","en"] as const){
   insert("product_translations",[id,locale,item.description[locale],null]);
   for(const [index,feature] of item.features[locale].entries()) insert("product_features",[id,locale,index,feature]);
 }
 for(const [store,listing] of Object.entries(item.storeListings ?? {})) insert("store_listings",[uuid(`${store}:${listing.id}`),id,store,listing.id,JSON.stringify(listing),time]);
 const document=seedLegal[item.slug]?.at(-1);
 for(const [kind,version] of Object.entries(document ?? {})){
    const documentId=uuid(`${id}:${kind}`), versionId=uuid(`${documentId}:v1`);
    insert("legal_documents",[documentId,id,kind,versionId,time,time]);
    insert("legal_document_versions",[versionId,documentId,1,JSON.stringify(version),version.effective,time]);
 }
}
const ads=readFileSync(new URL("../apps/web/public/app-ads.txt",import.meta.url),"utf8");
const network=uuid("admob");
insert("ad_networks",[network,"Google AdMob","google.com",1,time,time]);
for(const row of ads.split("\n").map((line)=>line.trim()).filter((line)=>line&&!line.startsWith("#"))){
 const [domain,publisher,relationship,certification]=row.split(",").map((v)=>v.trim());
 insert("ad_sellers",[uuid(`${domain}:${publisher}`),network,domain,publisher,relationship,certification,1,1,time,time]);
}
const settings={studioName:"MZG Studio",contactEmail:"muratbalci269@gmail.com",defaultLocale:"en",theme:"dark",analyticsEnabled:false};
insert("site_settings",["global",JSON.stringify(settings),time]);
insert("publication_jobs",[uuid("baseline"),"SUCCEEDED",JSON.stringify({products:items.filter((entry)=>entry.status==="PUBLISHED"),legal:Object.fromEntries(Object.entries(seedLegal).map(([key,versions])=>[key,versions.at(-1)])),settings,appAds:ads,media:[]}),null,time,time,null]);
process.stdout.write(sql.join("\n")+"\n");
