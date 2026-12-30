import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { app } from "../src/index";
import { inspectImage } from "../src/media";
import { verifyIdentity } from "../src/security";

const actorId="f088da35-c26b-4834-966c-cd7af53ba045";
const issuer="https://test-team.cloudflareaccess.com", audience="test-api", admin="https://admin.mzgstudio.com", web="https://mzgstudio.com";
const site="https://api.mzgstudio.com";
const timestamp="2026-12-01T00:00:00.000Z";
let sqlite, env, token, jwk, keys, background;
function binding(){
  function prepare(sql) {
    let params=[];
    const statement=sqlite.prepare(sql);
    const api={
      bind(...values){params=values;return api;},
      async run(){if(/^SELECT/i.test(sql))return {success:true,results:statement.all(...params)};return {success:true,meta:statement.run(...params)};},
      async raw(){statement.setReturnArrays(true);return statement.all(...params);},
      async first(){return statement.get(...params)??null;},
      async all(){return {success:true,results:statement.all(...params)};},
    };
    return api;
  }
  return {prepare, async batch(queries){sqlite.exec("BEGIN");try{const result=[];for(const item of queries)result.push(await item.run());sqlite.exec("COMMIT");return result;}catch(error){sqlite.exec("ROLLBACK");throw error;}}};
}
async function sign(issuerOverride=issuer,audienceOverride=audience,expiry="2h"){
  return await new SignJWT({email:"owner@example.test"}).setProtectedHeader({alg:"RS256",kid:"key"}).setIssuer(issuerOverride).setAudience(audienceOverride).setSubject("owner").setExpirationTime(expiry).sign(keys.privateKey);
}
beforeAll(async()=>{
  keys=await generateKeyPair("RS256",{extractable:true});jwk={...await exportJWK(keys.publicKey),kid:"key",alg:"RS256"};token=await sign();
});
beforeEach(()=>{
  sqlite=new DatabaseSync(":memory:");
  for (const name of ["0001_initial.sql","0004_publication_changes.sql"]) sqlite.exec(readFileSync(new URL("../../../packages/database/migrations/"+name,import.meta.url),"utf8"));
  sqlite.prepare("INSERT INTO admin_users VALUES (?,?,?,?,?,?)").run(actorId,"owner@example.test","OWNER",1,timestamp,timestamp);
  const kv=new Map();background=[];
  env={DB:binding(),APP_ENV:"production",API_HOST:"api.mzgstudio.com",ADMIN_ORIGIN:admin,WEB_ORIGIN:web,ACCESS_ISSUER:issuer,ACCESS_AUDIENCE:audience,RATE_LIMIT_SALT:"integration test salt",PUBLICATION_BUILD_TOKEN:"build-test-token",WEB_DEPLOY_HOOK:"https://api.cloudflare.com/client/v4/workers/builds/deploy_hooks/test",TURNSTILE_SECRET:"test",PUBLIC_CACHE:{get:(key)=>kv.get(key),put:(key,value)=>kv.set(key,JSON.parse(value))}};
  vi.stubGlobal("fetch",vi.fn(async(url,init)=>{
    // The Workers runtime throws on this value.
    if(init?.redirect==="error")throw new TypeError("Invalid redirect value");
    if(String(url).includes("/cdn-cgi/access/certs"))return Response.json({keys:[jwk]});
    if(String(url).includes("turnstile"))return Response.json({success:true,hostname:"mzgstudio.com",action:"contact"});
    if(String(url).includes("deploy_hooks"))return Response.json({ok:true});
    return new Response(null,{status:404});
  }));
});
afterEach(()=>{vi.unstubAllGlobals();sqlite.close();});
function request(path,{method="GET",payload,auth=true,origin,host=site}={}){
 const target=`${host}/api/v1/${path}`;
 return app.fetch(new Request(target,{method,headers:{...(auth?{"Cf-Access-Jwt-Assertion":token}:{}),...(origin?{Origin:origin,"X-MZG-Request":"1"}:{}),...(payload?{"Content-Type":"application/json"}:{})},body:payload?JSON.stringify(payload):undefined}),env,{waitUntil(p){background.push(p);}});
}
const sample={slug:"sample-app",name:"Sample",category:"apps",status:"DRAFT",featured:false,displayOrder:0,description:{en:"Existing content",tr:"Mevcut içerik"},features:{en:["One"],tr:["Bir"]},platforms:["android"],storeLinks:{},screenshotAssets:[]};

describe("admin and public APIs",()=>{
 it("validates JWT signature, audience, and expiry",async()=>{
   const key=async()=>keys.publicKey;
   await expect(verifyIdentity(token,issuer,audience,key)).resolves.toBe("owner@example.test");
   await expect(verifyIdentity(await sign(issuer,"other"),issuer,audience,key)).rejects.toThrow();
   await expect(verifyIdentity(await sign(issuer,audience,1),issuer,audience,key)).rejects.toThrow();
   const foreign=await generateKeyPair("RS256");await expect(verifyIdentity(token,issuer,audience,async()=>foreign.publicKey)).rejects.toThrow();
 });
 it("enforces the Worker host, authentication, role, and request origin",async()=>{
   expect((await request("admin/me",{auth:false})).status).toBe(401);
   expect((await request("admin/me",{host:"https://api.workers.dev"})).status).toBe(404);
   expect((await request("admin/products",{method:"POST",payload:sample,origin:"https://wrong.example"})).status).toBe(403);
   sqlite.prepare("UPDATE admin_users SET role='VIEWER'").run();
   expect((await request("admin/products",{method:"POST",payload:sample,origin:admin})).status).toBe(403);
 });
 it("requires Access, an active account, an application grant and a same-origin mutation",async()=>{
   const base = site + "/api/v1/admin/applications/reflex-rush";
   const authenticated = {"Cf-Access-Jwt-Assertion": token, Origin: admin};
   const mutation = {...authenticated, "X-MZG-Request": "1", "Content-Type": "application/json", "Idempotency-Key": "studio-test-01"};
   const send = (path, headers = authenticated, method = "GET") =>
     app.fetch(new Request(base + path, {method, headers, body: method === "POST" ? '{ "body": "case note" }' : undefined}), env);
   const notes = "/players/" + actorId + "/notes";
   expect((await send("/health", {Origin: admin})).status).toBe(401);
   expect((await send("/health", {...authenticated, "Cf-Access-Jwt-Assertion": await sign(issuer,"wrong")})).status).toBe(401);
   expect((await send("/health")).status).toBe(403);
   Object.assign(env, {
     REFLEX_RUSH_ADMIN_KEY_ID: "studio-test", REFLEX_RUSH_ADMIN_SECRET: "0".repeat(40),
     REFLEX_RUSH_ADMIN_ORIGIN: "https://reflex.example",
     REFLEX_RUSH_ADMIN_ROLE_BINDINGS: JSON.stringify({[actorId]: "PLAYER_SUPPORT"}),
   });
   sqlite.prepare("UPDATE admin_users SET active=0").run();
   expect((await send("/health")).status).toBe(401);
   sqlite.prepare("UPDATE admin_users SET active=1, role='VIEWER'").run();
   expect((await send(notes, {...mutation, Origin:"https://other.example"}, "POST")).status).toBe(403);
   expect((await send(notes, authenticated, "POST")).status).toBe(403);
   expect((await send("/audit")).status).toBe(403);
   const preflight = await send(notes, {Origin:admin}, "OPTIONS");
   expect(preflight.headers.get("Access-Control-Allow-Headers")).toContain("Idempotency-Key");
   globalThis.fetch.mockImplementation(async (url, init) => {
     expect(url.href).toBe("https://reflex.example/api/v1/admin" + notes);
     expect(init.headers.get("x-admin-actor")).toBe(actorId);
     expect(init.headers.get("x-admin-role")).toBe("PLAYER_SUPPORT");
     expect(Buffer.from(init.body).toString()).toBe('{ "body": "case note" }');
     return Response.json({id:"note"});
   });
   const write = await send(notes, mutation, "POST");
   expect(write.status).toBe(200);
   expect(write.headers.get("Access-Control-Allow-Origin")).toBe(admin);
   expect(await write.json()).toEqual({id:"note"});
   expect((await request("admin/products",{method:"POST",payload:sample,origin:admin})).status).toBe(403);
 });
 it("creates, edits, duplicates and archives a product with audit and translation rows",async()=>{
   let response=await request("admin/products",{method:"POST",payload:sample,origin:admin});
   expect(response.status).toBe(201);
   const {id}=await response.json();
   expect(sqlite.prepare("SELECT count(*) AS n FROM product_translations").get().n).toBe(2);
   response=await request(`admin/products/${id}`,{method:"PUT",payload:{...sample,name:"Updated"},origin:admin});
   expect(response.status).toBe(200);
   expect((await (await request(`admin/products/${id}`)).json()).name).toBe("Updated");
   expect((await request(`admin/products/${id}/duplicate`,{method:"POST",origin:admin})).status).toBe(201);
   expect((await request(`admin/products/${id}`,{method:"DELETE",origin:admin})).status).toBe(200);
   expect(sqlite.prepare("SELECT status FROM products WHERE id=?").get(id).status).toBe("ARCHIVED");
   expect(sqlite.prepare("SELECT count(*) n FROM audit_logs").get().n).toBe(4);
 });
 it("rejects invalid contact data and verifies Turnstile before storing a message",async()=>{
   expect((await request("public/contact",{method:"POST",origin:web,payload:{email:"no"}})).status).toBe(422);
   const result=await request("public/contact",{method:"POST",origin:web,payload:{name:"Contact",email:"contact@example.test",subject:"Feedback",message:"This is a legitimate test message",turnstile:"token"}});
   expect(result.status).toBe(201);
   expect(sqlite.prepare("SELECT count(*) n FROM contact_messages").get().n).toBe(1);
   expect((await request("admin/messages",{auth:false})).status).toBe(401);
 });
 it("keeps a pending snapshot private, promotes only deployed content, and changes the public ETag",async()=>{
   const baseline="4434a307-089e-4377-b77c-840f7d35c998";
   sqlite.prepare("INSERT INTO publication_jobs VALUES (?,'SUCCEEDED',?,NULL,?,?,NULL,NULL)").run(baseline,JSON.stringify({products:[],legal:{},settings:{},appAds:"",media:[]}),timestamp,timestamp);
   const a=await request("public/snapshot",{auth:false});expect(a.headers.get("etag")).toBe(`"${baseline}"`);
   const draft = await request("admin/products",{method:"POST",payload:sample,origin:admin});
   const {id:draftId} = await draft.json();
   const policy = await request("admin/legal",{method:"POST",origin:admin,payload:{productId:draftId,kind:"privacy",body:{en:"Policy",tr:"Politika"},publish:true}});
   expect(policy.status).toBe(201);
   await request("admin/products",{method:"POST",payload:{...sample,slug:"public-app",status:"PUBLISHED"},origin:admin});
   const next=await request("admin/publications",{method:"POST",origin:admin});
   expect(next.status).toBe(202);
   const {id}=await next.json();
   expect((await (await request("public/products",{auth:false})).json())).toEqual([]);
   expect((await request("build/snapshot",{auth:false})).status).toBe(404);
   expect((await (await request("admin/publications/reconcile",{method:"POST",origin:admin})).json()).status).toBe("deploying");
   globalThis.fetch.mockImplementation(async(_url,init)=>{if(init?.redirect==="error")throw new TypeError("Invalid redirect value");return Response.json({id});});
   expect((await (await request("admin/publications/reconcile",{method:"POST",origin:admin})).json()).status).toBe("SUCCEEDED");
   const b=await request("public/snapshot",{auth:false});
   expect(b.headers.get("etag")).toBe(`"${id}"`);
   const published = await b.json();
   expect(published.products.map((p)=>p.slug)).toEqual(["public-app"]);
   expect(published.legal["sample-app"].privacy.body[0].tr).toBe("Politika");
   expect(published.legalProductNames["sample-app"]).toBe(sample.name);
 });
 it("creates independent legal revisions and does not publish a draft revision",async()=>{
   const product=await request("admin/products",{method:"POST",payload:sample,origin:admin});const {id}=await product.json();
   const v=await request("admin/legal",{method:"POST",origin:admin,payload:{productId:id,kind:"privacy",body:{en:"Draft",tr:"Taslak"},publish:false}});
   expect(v.status).toBe(201);const doc=await v.json();
   expect(sqlite.prepare("SELECT published_version_id v FROM legal_documents").get().v).toBe(null);
   expect((await request(`admin/legal/${doc.id}/publish/${doc.version}`,{method:"POST",origin:admin})).status).toBe(200);
   expect(sqlite.prepare("SELECT published_version_id v FROM legal_documents").get().v).toBe(doc.version);
 });
 it("deduplicates analytics without storing client identity",async()=>{
   const s=JSON.stringify({products:[],legal:{},settings:{analyticsEnabled:true},appAds:"",media:[]});
   sqlite.prepare("INSERT INTO publication_jobs VALUES (?,'SUCCEEDED',?,NULL,?,?,NULL,NULL)").run(actorId,s,timestamp,timestamp);
   const payload={id:"ae7ce259-bdf0-40b4-b400-d6203afbcf4b",type:"page_view",path:"/en"};
   expect((await request("public/events",{method:"POST",origin:web,payload})).status).toBe(204);
   expect((await request("public/events",{method:"POST",origin:web,payload})).status).toBe(204);
   expect(sqlite.prepare("SELECT count FROM page_views").get().count).toBe(1);
 });
 it("retains linked listings when both store sources fail",async()=>{
   sqlite.prepare("INSERT INTO store_listings VALUES (?,NULL,?,?,?,?)").run(actorId,"googlePlay","com.existing","{}",timestamp);
   const result=await request("admin/stores/sync",{method:"POST",origin:admin});
   expect(result.status).toBe(202);await Promise.all(background);
   expect(sqlite.prepare("SELECT status FROM store_sync_jobs").get().status).toBe("FAILED");
   expect(sqlite.prepare("SELECT external_id FROM store_listings").get().external_id).toBe("com.existing");
 });
 it("adds new store apps, links existing ones and publishes only them",async()=>{
   const app=(trackId,trackName)=>({wrapperType:"software",artistId:6821360796,trackId,trackName,trackViewUrl:`https://apps.apple.com/tr/app/x/id${trackId}?uo=4`,description:"First line\nMore",genreIds:["6014"]});
   const stores=globalThis.fetch.getMockImplementation();
   globalThis.fetch.mockImplementation(async(url,init)=>String(url).includes("itunes.apple.com")?Response.json({results:[app(1,"Sample App : Tagline"),app(2,"Işık Oyunu"),app(3,"Gone")]}):stores(url,init));
   const create=(payload)=>request("admin/products",{method:"POST",origin:admin,payload:{...sample,storeLinks:{},...payload}});
   await create({slug:"sample-app",name:"Sample App",status:"COMING_SOON"});
   await create({slug:"gone",name:"Gone",status:"ARCHIVED"});
   await create({slug:"unrelated",name:"Unrelated",status:"PUBLISHED"});
   sqlite.prepare("INSERT INTO publication_jobs VALUES (?,'SUCCEEDED',?,NULL,?,?,NULL,NULL)").run(actorId,JSON.stringify({products:[{slug:"live",name:"Live"}],legal:{},legalProductNames:{},settings:{},appAds:"",media:[]}),timestamp,timestamp);
   const scan=async()=>{expect((await request("admin/stores/sync",{method:"POST",origin:admin})).status).toBe(202);await Promise.all(background);};
   await scan();
   expect(sqlite.prepare("SELECT slug,status FROM products ORDER BY slug").all().map((row)=>({...row}))).toEqual([
     {slug:"gone",status:"ARCHIVED"},{slug:"isik-oyunu",status:"PUBLISHED"},{slug:"sample-app",status:"PUBLISHED"},{slug:"unrelated",status:"PUBLISHED"}]);
   const job=sqlite.prepare("SELECT status,snapshot FROM publication_jobs WHERE id<>?").get(actorId);
   expect(job.status).toBe("DEPLOYING");
   expect(JSON.parse(job.snapshot).products.map((item)=>item.slug).sort()).toEqual(["isik-oyunu","live","sample-app"]);
   await scan();
   expect(sqlite.prepare("SELECT count(*) n FROM products").get().n).toBe(4);
   const all=await (await request("admin/stores?from=&to=")).json();
   expect(all.items).toHaveLength(2);
   expect(all.items.some((item)=>item.payload.errors.includes("Gone: PRODUCT_ARCHIVED"))).toBe(true);
   expect((await (await request("admin/stores?from=2000-01-01&to=2000-01-02")).json()).items).toEqual([]);
 });
 it("generates app-ads.txt from enabled, verified seller entries only",async()=>{
   await request("admin/products",{method:"POST",origin:admin,payload:{...sample,status:"PUBLISHED"}});
   const network=await request("admin/ads/networks",{method:"POST",origin:admin,payload:{name:"Test network",domain:"example.test",enabled:true}});
   const {id}=await network.json();
   const base={networkId:id,domain:"example.test",relationship:"DIRECT",enabled:true};
   expect((await request("admin/ads/sellers",{method:"POST",origin:admin,payload:{...base,publisherId:"test-approved",verified:true}})).status).toBe(201);
   expect((await request("admin/ads/sellers",{method:"POST",origin:admin,payload:{...base,publisherId:"test-unverified",verified:false}})).status).toBe(201);
   const invite=await request("admin/publications",{method:"POST",origin:admin});
   expect(invite.status).toBe(202);
   const {appAds}=JSON.parse(sqlite.prepare("SELECT snapshot FROM publication_jobs").get().snapshot);
   expect(appAds).toBe("example.test, test-approved, DIRECT\n");
 });
 it("edits the verified app-ads text and disables removed sellers",async()=>{
   const save=(content,previous="")=>request("admin/ads/app-ads",{method:"PUT",origin:admin,payload:{content,previous,verified:true}});
   expect((await save("example.test, invalid value, DIRECT")).status).toBe(422);
   expect((await save("example.test, account-a, DIRECT\nexample.test, account-a, RESELLER")).status).toBe(422);
   expect((await save("example.test, account-a, DIRECT\nexample.test, account-b, RESELLER")).status).toBe(200);
   const first=(await (await request("admin/ads")).json()).preview;
   expect(first).toBe("example.test, account-a, DIRECT\nexample.test, account-b, RESELLER");
   expect((await save("example.test, account-a, RESELLER",first)).status).toBe(200);
   expect((await save("",first)).status).toBe(409);
   const next=await (await request("admin/ads")).json();
   expect(next.preview).toBe("example.test, account-a, RESELLER");
   expect(next.sellers.find(s=>s.publisher_id==="account-b").enabled).toBe(0);
   sqlite.prepare("UPDATE admin_users SET role='EDITOR'").run();
   expect((await save("",next.preview)).status).toBe(403);
 });
 it("rejects non-images and MIME-spoofed uploads",()=>{
   const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=","base64");
   expect(inspectImage(png,"image/png")).toMatchObject({width:1,height:1});
   expect(()=>inspectImage(png,"image/jpeg")).toThrow();
   expect(()=>inspectImage(new TextEncoder().encode("<svg></svg>"),"image/svg+xml")).toThrow();
 });
});
