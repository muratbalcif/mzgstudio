import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { ZodError } from "zod";
import { canOperate, canWrite } from "@mzg/shared";
import { adminRoutes } from "./admin";
import { legalRoutes } from "./legal";
import { mediaRoutes } from "./media";
import { productRoutes } from "./products";
import { publicRoutes } from "./public";
import { publicationRoutes, reconcile } from "./publication";
import { scheduleStoreSync, storeRoutes } from "./stores";
import { authenticate, limit } from "./security";
import type { Api } from "./repository";
import { type Env } from "./env";
import { purchaseAdminRoutes } from "./purchases/admin-routes";
import { purchaseRoutes } from "./purchases/routes";
import { reflexRushResource } from "@mzg/shared/reflex-rush";
import { forwardReflexRush } from "./reflex-rush/gateway";
import { PurchaseReconciliationService } from "./purchases/reconciliation";

const app = new Hono<Api>();
const prefix="/api/v1";
const reflexRushPath = prefix + "/admin/" + reflexRushResource;
const isReflexRush = (path: string) => path.startsWith(reflexRushPath + "/");
app.use("*",secureHeaders({xFrameOptions:"DENY",referrerPolicy:"no-referrer",xContentTypeOptions:"nosniff"}));
app.use("*",async(c,next)=>{
  if(c.env.APP_ENV==="production" && (!c.env.API_HOST || new URL(c.req.url).host!==c.env.API_HOST)) return c.json({error:"NOT_FOUND"},404);
  const path=c.req.path, admin=path.startsWith(prefix+"/admin/"), pub=path.startsWith(prefix+"/public/");
  const origin=c.req.header("Origin");
  const allowed=admin ? c.env.ADMIN_ORIGIN : c.env.WEB_ORIGIN;
  if(origin && origin!==allowed && (admin || pub)) return c.json({error:"ORIGIN_DENIED"},403);
  if(origin===allowed && origin && (admin || pub)){
    c.header("Access-Control-Allow-Origin",origin);
    c.header("Access-Control-Allow-Credentials","true");
    c.header("Access-Control-Allow-Headers",isReflexRush(path) ? "Content-Type, X-MZG-Request, Idempotency-Key" : "Content-Type, X-MZG-Request");
    if (isReflexRush(path)) c.header("Access-Control-Expose-Headers","Idempotent-Replay");
    c.header("Access-Control-Allow-Methods",isReflexRush(path) ? "GET, POST, PATCH, OPTIONS" : "GET, POST, PUT, DELETE, OPTIONS");
    c.header("Vary","Origin");
    if(c.req.method==="OPTIONS") return c.body(null,204);
  }
  if((admin || pub) && !["GET","HEAD","OPTIONS"].includes(c.req.method)){
    if(origin!==allowed || !origin || c.req.header("X-MZG-Request")!=="1") return c.json({error:"CSRF_DENIED"},403);
  }
  await next();
});
app.use("*",bodyLimit({maxSize:5_350_000,onError:(c)=>c.json({error:"BODY_TOO_LARGE"},413)}));
app.get(prefix+"/health",(c)=>c.json({ok:true}));
app.use(prefix+"/admin/*",async(c,next)=>{
  c.header("Cache-Control","private, no-store");
  const actor=await authenticate(c.env,c.req.header("Cf-Access-Jwt-Assertion"));
  if(!actor) return c.json({error:"UNAUTHORIZED"},401);
  if(!await limit(c.env,"admin",actor.id,350,60)) return c.json({error:"RATE_LIMITED"},429);
  if(!isReflexRush(new URL(c.req.url).pathname) && !["GET","HEAD"].includes(c.req.method) && !canWrite(actor.role)) return c.json({error:"FORBIDDEN"},403);
  if(c.req.path.startsWith(prefix+"/admin/publications") && !canOperate(actor.role)) return c.json({error:"FORBIDDEN"},403);
  if(c.req.path.startsWith(prefix+"/admin/messages") && !canOperate(actor.role)) return c.json({error:"FORBIDDEN"},403);
  if(c.req.path.startsWith(prefix+"/admin/purchases") && !canOperate(actor.role) && !["GET","HEAD"].includes(c.req.method)) return c.json({error:"FORBIDDEN"},403);
  c.set("actor",actor);
  await next();
});
app.get(prefix+"/build/snapshot",async(c)=>{
  if(!c.env.PUBLICATION_BUILD_TOKEN || c.req.header("Authorization")!==`Bearer ${c.env.PUBLICATION_BUILD_TOKEN}`) return c.json({error:"NOT_FOUND"},404);
  const row=await c.env.DB.prepare("SELECT id,snapshot FROM publication_jobs WHERE status IN ('DEPLOYING','PENDING','SUCCEEDED') ORDER BY CASE WHEN status='SUCCEEDED' THEN 1 ELSE 0 END,updated_at DESC LIMIT 1").first<{id:string;snapshot:string}>();
  return row ? c.json({id:row.id,...JSON.parse(row.snapshot)},200,{"Cache-Control":"private, no-store"}) : c.json({error:"NO_PUBLICATION"},404);
});
app.get(prefix+"/build/media/:id",async(c)=>{
  if(!c.env.PUBLICATION_BUILD_TOKEN || c.req.header("Authorization")!==`Bearer ${c.env.PUBLICATION_BUILD_TOKEN}`) return c.json({error:"NOT_FOUND"},404);
  const row=await c.env.DB.prepare("SELECT object_key,mime FROM media_assets WHERE id=?").bind(c.req.param("id")).first<{object_key:string;mime:string}>();
  if(!row) return c.json({error:"NOT_FOUND"},404);
  const object=await c.env.MEDIA.get(row.object_key);
  return object ? c.body(object.body,200,{"Content-Type":row.mime,"Cache-Control":"private, no-store"}) : c.json({error:"NOT_FOUND"},404);
});
app.route(prefix+"/public",publicRoutes);
app.route(prefix+"/purchases",purchaseRoutes);
app.use(reflexRushPath + "/*", bodyLimit({
  maxSize: 256_000, onError: c => c.json({error:{code:"RR_BODY_TOO_LARGE"}},413),
}));
app.all(reflexRushPath + "/*", async c => {
  const pathname = new URL(c.req.url).pathname;
  if (!isReflexRush(pathname)) return c.json({error:{code:"RR_ROUTE_NOT_ALLOWED"}},404);
  const upstream = await forwardReflexRush(c.req.raw, c.env, c.get("actor").id, pathname.slice(reflexRushPath.length));
  return c.newResponse(upstream.body, upstream);
});
app.route(prefix+"/admin",adminRoutes);
app.route(prefix+"/admin/products",productRoutes);
app.route(prefix+"/admin/legal",legalRoutes);
app.route(prefix+"/admin/media",mediaRoutes);
app.route(prefix+"/admin/stores",storeRoutes);
app.route(prefix+"/admin/publications",publicationRoutes);
app.route(prefix+"/admin/purchases",purchaseAdminRoutes);
app.notFound((c)=>c.json({error:"NOT_FOUND"},404));
app.onError((error,c)=>{
  if(error instanceof ZodError) return c.json({error:"VALIDATION",issues:error.issues.map(({path,message})=>({path,message}))},422);
  if(error instanceof SyntaxError) return c.json({error:"INVALID_JSON"},400);
  if(/UNIQUE constraint|FOREIGN KEY constraint/i.test(error.message)) return c.json({error:"CONFLICT"},409);
  if(error.message==="NO_PUBLISHED_PRODUCTS") return c.json({error:"NO_PUBLISHED_PRODUCTS"},422);
  return c.json({error:"INTERNAL"},500);
});

export default {
  fetch:app.fetch,
  async scheduled(controller:ScheduledController,env:Env){
    if(controller.cron==="0 3 * * *"){
      if(env.SCHEDULED_STORE_SYNC==="true")await scheduleStoreSync(env);
      return;
    }
    await Promise.all([reconcile(env),new PurchaseReconciliationService(env).tick(),env.DB.batch([
      env.DB.prepare("DELETE FROM rate_limits WHERE expires_at<?").bind(Math.floor(Date.now()/1000)),
      env.DB.prepare("DELETE FROM event_dedup WHERE recorded_at<datetime('now','-2 days')"),
      env.DB.prepare("DELETE FROM page_views WHERE day<date('now','-365 days')"),
      env.DB.prepare("DELETE FROM outbound_clicks WHERE day<date('now','-365 days')"),
      env.DB.prepare("DELETE FROM contact_messages WHERE status='ARCHIVED' AND updated_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-180 days')"),
    ])]);
    const deleted=await env.DB.prepare("SELECT object_key FROM media_assets WHERE deleted_at IS NOT NULL AND deleted_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day') LIMIT 100").all<{object_key:string}>();
    if(deleted.results.length){
      await env.MEDIA.delete(deleted.results.map(({object_key})=>object_key));
      await env.DB.batch(deleted.results.map(({object_key})=>env.DB.prepare("DELETE FROM media_assets WHERE object_key=? AND deleted_at IS NOT NULL").bind(object_key)));
    }
  }
} satisfies ExportedHandler<Env>;

export { app };
