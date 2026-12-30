import { Hono } from "hono";
import { contact, event } from "@mzg/validation";
import { id, now } from "./env";
import { activeSnapshot } from "./publication";
import { limit } from "./security";
import type { Api, C } from "./repository";

export const publicRoutes = new Hono<Api>();

async function snapshot(c:C) {
  const active = await c.env.DB.prepare("SELECT id FROM publication_jobs WHERE status='SUCCEEDED' ORDER BY rowid DESC LIMIT 1").first<{id:string}>();
  if (!active) return;
  const key=`snapshot:${active.id}`;
  const cached=await c.env.PUBLIC_CACHE.get<NonNullable<Awaited<ReturnType<typeof activeSnapshot>>>>(key,"json");
  if (cached) return cached;
  const data=await activeSnapshot(c.env);
  if (data) c.executionCtx.waitUntil(c.env.PUBLIC_CACHE.put(`snapshot:${data.id}`,JSON.stringify(data),{expirationTtl:3600}));
  return data;
}

async function read(c:C, select:(value:NonNullable<Awaited<ReturnType<typeof snapshot>>>)=>unknown, plain=false) {
  const value=await snapshot(c);
  if(!value) return c.json({error:"NO_PUBLICATION"},503);
  const data=select(value);
  if(data===undefined) return c.json({error:"NOT_FOUND"},404);
  const tag=`"${value.id}"`;
  c.header("ETag",tag);
  c.header("Cache-Control","public, max-age=0, must-revalidate");
  if(c.req.header("If-None-Match")===tag) return c.body(null,304);
  return plain ? c.text(String(data)) : c.json(data);
}

publicRoutes.get("/snapshot",(c)=>read(c,(value)=>value));
publicRoutes.get("/products",(c)=>read(c,(value)=>c.req.query("featured")==="true" ? value.products.filter((item)=>item.featured) : value.products));
publicRoutes.get("/products/:slug",(c)=>read(c,(value)=>value.products.find((item)=>item.slug===c.req.param("slug"))));
publicRoutes.get("/settings",(c)=>read(c,(value)=>value.settings));
publicRoutes.get("/legal/:product/:type",(c)=>read(c,(value)=>value.legal[c.req.param("product")]?.[c.req.param("type")]));
publicRoutes.get("/app-ads.txt",(c)=>read(c,(value)=>value.appAds,true));

publicRoutes.post("/contact",async(c)=>{
  const env=c.env;
  if (!env.TURNSTILE_SECRET || !env.WEB_ORIGIN) return c.json({error:"CONTACT_UNAVAILABLE"},503);
  if (!await limit(env,"contact",c.req.header("CF-Connecting-IP") ?? "local",5,600)) return c.json({error:"RATE_LIMITED"},429);
  const value=contact.parse(await c.req.json());
  const result=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({secret:env.TURNSTILE_SECRET,response:value.turnstile}),signal:AbortSignal.timeout(8000),
  });
  const check=await result.json<{success?:boolean;hostname?:string;action?:string}>();
  if(!result.ok || !check.success || check.hostname!==new URL(env.WEB_ORIGIN).hostname || check.action!=="contact") return c.json({error:"CAPTCHA_INVALID"},422);
  const time=now(), day=time.slice(0,10);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO contact_messages(id,name,email,subject,message,product_slug,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)").bind(id(),value.name,value.email,value.subject,value.message,value.product ?? null,time,time),
    env.DB.prepare("INSERT INTO outbound_clicks VALUES (?,?,?,1) ON CONFLICT(day,kind,product_slug) DO UPDATE SET count=count+1").bind(day,"contact",value.product ?? ""),
  ]);
  if(env.RESEND_API_KEY && env.CONTACT_NOTIFY_TO && env.CONTACT_NOTIFY_FROM){
    c.executionCtx.waitUntil(fetch("https://api.resend.com/emails",{
      method:"POST",redirect:"manual",headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,"Content-Type":"application/json"},
      body:JSON.stringify({from:env.CONTACT_NOTIFY_FROM,to:[env.CONTACT_NOTIFY_TO],subject:"New MZG Studio contact message",text:`A new message is available in the admin inbox. ${env.ADMIN_ORIGIN ?? ""}/#messages`}),
      signal:AbortSignal.timeout(8000),
    }).then(()=>undefined,()=>undefined));
  }
  return c.json({ok:true},201);
});

publicRoutes.post("/events",async(c)=>{
  const value=event.parse(await c.req.json());
  const active=await snapshot(c);
  if (!active || active.settings.analyticsEnabled!==true) return c.body(null,204);
  if (!await limit(c.env,"events",c.req.header("CF-Connecting-IP") ?? "local",60,60)) return c.json({error:"RATE_LIMITED"},429);
  const slug=value.product ?? "";
  if (slug && !active.products.some((item)=>item.slug===slug)) return c.json({error:"NOT_FOUND"},404);
  const time=now(), day=time.slice(0,10);
  const db=c.env.DB;
  const count=value.type==="page_view" || value.type==="product_view"
    ? db.prepare("INSERT INTO page_views(day,path,product_slug,source,platform,count) SELECT ?,?,?,?,?,1 WHERE changes()=1 ON CONFLICT(day,path,product_slug,source,platform) DO UPDATE SET count=count+1").bind(day,value.path,slug,value.source ?? "direct",value.platform ?? "unknown")
    : db.prepare("INSERT INTO outbound_clicks(day,kind,product_slug,count) SELECT ?,?,?,1 WHERE changes()=1 ON CONFLICT(day,kind,product_slug) DO UPDATE SET count=count+1").bind(day,value.type,slug);
  await db.batch([db.prepare("INSERT OR IGNORE INTO event_dedup VALUES (?,?)").bind(value.id,time),count]);
  return c.body(null,204);
});
