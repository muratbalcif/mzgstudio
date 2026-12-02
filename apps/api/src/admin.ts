import { formatAppAds, parseAppAds } from "./app-ads";
import { Hono } from "hono";
import { z } from "zod";
import { canOperate } from "@mzg/shared";
import { messageUpdate, network, seller, settings, user, uuid, https } from "@mzg/validation";
import { id, now } from "./env";
import { list, mutate, pagination, type Api, type C } from "./repository";

export const adminRoutes = new Hono<Api>();
adminRoutes.get("/me",(c)=>c.json(c.get("actor")));
adminRoutes.get("/session",(c)=>c.env.ADMIN_ORIGIN ? c.redirect(c.env.ADMIN_ORIGIN,303) : c.json({error:"UNCONFIGURED"},503));
adminRoutes.get("/dashboard",async(c)=>{
  const db=c.env.DB;
  const [products,messages,stores,publications,activity,views,clicks,unread]=await Promise.all([
    list(db,"SELECT category,status,count(*) count FROM products WHERE deleted_at IS NULL GROUP BY category,status"),
    list(db,"SELECT id,subject,status,created_at FROM contact_messages ORDER BY created_at DESC LIMIT 6"),
    list(db,"SELECT id,status,created_at FROM store_sync_jobs ORDER BY created_at DESC LIMIT 5"),
    list(db,"SELECT id,status,created_at FROM publication_jobs ORDER BY created_at DESC LIMIT 5"),
    list(db,"SELECT action,resource,created_at FROM audit_logs ORDER BY created_at DESC LIMIT 8"),
    list(db,"SELECT coalesce(sum(count),0) total FROM page_views"),
    list(db,"SELECT coalesce(sum(count),0) total FROM outbound_clicks WHERE kind!='contact'"),
    list(db,"SELECT count(*) total FROM contact_messages WHERE status='NEW'"),
  ]);
  const platforms=await list(db,"SELECT x.value platform,count(*) count FROM products,json_each(payload,'$.platforms') x WHERE deleted_at IS NULL AND status!='ARCHIVED' GROUP BY x.value");
  return c.json({products,messages,stores,publications,activity,views:views[0].total,clicks:clicks[0].total,unread:unread[0].total,platforms});
});
adminRoutes.get("/messages",async(c)=>{
  const {q,limit,offset}=pagination(c), status=c.req.query("status") ?? "";
  return c.json({ items:await list(c.env.DB,"SELECT * FROM contact_messages WHERE (?='' OR status=?) AND (?='' OR instr(lower(subject),?)>0 OR instr(lower(email),?)>0) ORDER BY created_at DESC LIMIT ? OFFSET ?",status,status,q,q,q,limit,offset) });
});
adminRoutes.put("/messages/:id",async(c)=>{
  const target=uuid.parse(c.req.param("id")), value=messageUpdate.parse(await c.req.json());
  await mutate(c,"messages","update",target,[c.env.DB.prepare("UPDATE contact_messages SET status=?,note=?,read_at=coalesce(read_at,?),updated_at=? WHERE id=?").bind(value.status,value.note ?? null,now(),now(),target)]);
  return c.json({ok:true});
});
adminRoutes.delete("/messages/:id",async(c)=>{
  if(!canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const target=uuid.parse(c.req.param("id"));
  await mutate(c,"messages","delete",target,[c.env.DB.prepare("DELETE FROM contact_messages WHERE id=?").bind(target)]);
  return c.json({ok:true});
});
adminRoutes.get("/audit",async(c)=>{
  const {limit,offset}=pagination(c);
  return c.json({items:await list(c.env.DB,"SELECT l.*,u.email FROM audit_logs l LEFT JOIN admin_users u ON u.id=l.actor_id ORDER BY l.created_at DESC LIMIT ? OFFSET ?",limit,offset)});
});
adminRoutes.get("/analytics",async(c)=>{
  const date=z.iso.date();
  const from=date.parse(c.req.query("from") ?? new Date(Date.now()-30*86400000).toISOString().slice(0,10)), to=date.parse(c.req.query("to") ?? now().slice(0,10));
  if (Date.parse(to)-Date.parse(from)>366*86400000 || to<from) return c.json({error:"INVALID_RANGE"},422);
  const [views,clicks]=await Promise.all([list(c.env.DB,"SELECT day,path,product_slug,source,platform,count FROM page_views WHERE day BETWEEN ? AND ? ORDER BY day",from,to),list(c.env.DB,"SELECT day,kind,product_slug,count FROM outbound_clicks WHERE day BETWEEN ? AND ? ORDER BY day",from,to)]);
  if(c.req.query("format")==="csv"){
    const quote=(value:unknown)=>'"'+String(value ?? "").replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
    return c.text(["day,type,path,product,source,platform,count",...views.map(v=>[v.day,"view",v.path,v.product_slug,v.source,v.platform,v.count].map(quote).join(",")),...clicks.map(v=>[v.day,v.kind,"",v.product_slug,"","",v.count].map(quote).join(","))].join("\n"),200,{"Content-Type":"text/csv","Content-Disposition":"attachment; filename=mzg-analytics.csv"});
  }
  const grouping=z.enum(["day","week","month"]).catch("day").parse(c.req.query("group"));
  function period(day:string){
    if(grouping==="month")return day.slice(0,7);
    if(grouping==="day")return day;
    const date=new Date(day+"T00:00:00Z");
    date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));
    return date.toISOString().slice(0,10);
  }
  const grouped=new Map<string,{period:string;views:number;clicks:number}>();
  for(const [field,entries] of [["views",views],["clicks",clicks]] as const){
    for(const row of entries){
      const key=period(String(row.day));
      const entry=grouped.get(key)??{period:key,views:0,clicks:0};
      entry[field]+=Number(row.count);
      grouped.set(key,entry);
    }
  }
  const trends=[...grouped.values()].sort((a,b)=>a.period.localeCompare(b.period));
  return c.json({views,clicks,trends});
});
adminRoutes.get("/settings",async(c)=>{
  const row=await c.env.DB.prepare("SELECT payload FROM site_settings WHERE id='global'").first<{payload:string}>();
  return c.json({settings:row ? JSON.parse(row.payload):{},social:await list(c.env.DB,"SELECT * FROM social_links ORDER BY display_order")});
});
adminRoutes.put("/settings",async(c)=>{
  if(!canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const input=settings.extend({social:z.array(z.object({label:z.string().trim().min(1).max(80),url:https})).max(25).optional()}).parse(await c.req.json());
  const {social,...value}=input, db=c.env.DB;
  await mutate(c,"settings","update","global",[
    db.prepare("INSERT INTO site_settings VALUES ('global',?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at").bind(JSON.stringify(value),now()),
    ...(social ? [db.prepare("DELETE FROM social_links"),...social.map((entry,index)=>db.prepare("INSERT INTO social_links VALUES (?,?,?,?,?)").bind(id(),entry.label,entry.url,index,now()))] : []),
    db.prepare("INSERT INTO seo_settings VALUES ('global',NULL,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at").bind(JSON.stringify(value.seo ?? {}),now()),
  ]);
  return c.json({ok:true});
});
adminRoutes.get("/users",async(c)=>c.get("actor").role==="OWNER" ? c.json({items:await list(c.env.DB,"SELECT * FROM admin_users ORDER BY email")}) : c.json({error:"FORBIDDEN"},403));
adminRoutes.put("/users/:id",async(c)=>saveUser(c,uuid.parse(c.req.param("id"))));
adminRoutes.post("/users",async(c)=>saveUser(c,id(),true));
async function saveUser(c:C,target:string,create=false){
  const actor=c.get("actor");
  if(actor.role!=="OWNER") return c.json({error:"FORBIDDEN"},403);
  const value=user.parse(await c.req.json());
  if(target===actor.id && (!value.active || value.role!=="OWNER" || value.email!==actor.email)) return c.json({error:"OWNER_SELF_CHANGE"},409);
  const db=c.env.DB;
  await mutate(c,"users",create?"create":"update",target,[
    create ? db.prepare("INSERT INTO admin_users VALUES (?,?,?,?,?,?)").bind(target,value.email,value.role,Number(value.active),now(),now())
      : db.prepare("UPDATE admin_users SET email=?,role=?,active=?,updated_at=? WHERE id=?").bind(value.email,value.role,Number(value.active),now(),target),
  ]);
  return c.json({id:target},create?201:200);
}
const visibleSellers = "SELECT s.* FROM ad_sellers s JOIN ad_networks n ON n.id=s.network_id WHERE s.enabled=1 AND s.verified=1 AND n.enabled=1 ORDER BY s.domain,s.publisher_id";
adminRoutes.get("/ads",async(c)=>c.json({
  networks:await list(c.env.DB,"SELECT * FROM ad_networks ORDER BY name"),
  sellers:await list(c.env.DB,"SELECT * FROM ad_sellers ORDER BY domain,publisher_id"),
  preview:formatAppAds(await list(c.env.DB,visibleSellers)),
}));
adminRoutes.put("/ads/app-ads", async (c) => {
  if (!canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const { content, previous } = z.object({ content:z.string().max(60_000), previous:z.string().max(60_000), verified:z.literal(true) }).parse(await c.req.json());
  const { entries, issues } = parseAppAds(content);
  if (issues.length) return c.json({error:"APP_ADS_INVALID",issues},422);
  if (entries.length > 500) return c.json({error:"APP_ADS_LIMIT"},422);

  const db = c.env.DB;
  const visible = await list(db, visibleSellers);
  if (formatAppAds(visible) !== previous) return c.json({error:"APP_ADS_STALE"},409);
  const at = now();
  const rows = JSON.stringify(entries.map((item) => ({ ...item, sellerId:id(), networkId:id() })));
  const visibleIds = JSON.stringify(visible.map((item)=>item.id));
  await mutate(c,"ads","edit-app-ads","app-ads.txt",[
    db.prepare(`INSERT INTO ad_networks(id,name,domain,enabled,created_at,updated_at)
      SELECT json_extract(e.value,'$.networkId'),json_extract(e.value,'$.domain'),json_extract(e.value,'$.domain'),1,?,?
      FROM json_each(?) e
      WHERE NOT EXISTS (SELECT 1 FROM ad_networks n WHERE n.enabled=1 AND n.domain=json_extract(e.value,'$.domain'))
      GROUP BY json_extract(e.value,'$.domain')
      ON CONFLICT(name) DO NOTHING`).bind(at,at,rows),
    db.prepare(`INSERT INTO ad_sellers(id,network_id,domain,publisher_id,relationship,certification,enabled,verified,created_at,updated_at)
      SELECT json_extract(e.value,'$.sellerId'), (SELECT n.id FROM ad_networks n
      WHERE n.domain=json_extract(e.value,'$.domain') AND n.enabled=1
      ORDER BY (n.id=(SELECT s.network_id FROM ad_sellers s WHERE s.domain=n.domain AND s.publisher_id=json_extract(e.value,'$.publisherId'))) DESC,n.id LIMIT 1),
      json_extract(e.value,'$.domain'),json_extract(e.value,'$.publisherId'),json_extract(e.value,'$.relationship'),json_extract(e.value,'$.certification'),1,1,?,?
      FROM json_each(?) e WHERE 1
      ON CONFLICT(domain,publisher_id) DO UPDATE SET network_id=excluded.network_id,relationship=excluded.relationship,certification=excluded.certification,enabled=1,verified=1,updated_at=excluded.updated_at`).bind(at,at,rows),
    db.prepare(`UPDATE ad_sellers SET enabled=0,updated_at=? WHERE id IN (SELECT value FROM json_each(?))
      AND NOT EXISTS (SELECT 1 FROM json_each(?) e WHERE json_extract(e.value,'$.domain')=ad_sellers.domain AND json_extract(e.value,'$.publisherId')=ad_sellers.publisher_id)`).bind(at,visibleIds,rows),
  ]);
  return c.json({ok:true});
});
for(const kind of ["networks","sellers"] as const){
  adminRoutes.post(`/ads/${kind}`,(c)=>saveAd(c,kind,id(),true));
  adminRoutes.put(`/ads/${kind}/:id`,(c)=>saveAd(c,kind,uuid.parse(c.req.param("id"))));
  adminRoutes.delete(`/ads/${kind}/:id`,async(c)=>{
    if(!canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
    const target=uuid.parse(c.req.param("id"));
    await mutate(c,"ads","delete",target,[c.env.DB.prepare(`DELETE FROM ${kind==="networks"?"ad_networks":"ad_sellers"} WHERE id=?`).bind(target)]);
    return c.json({ok:true});
  });
}
async function saveAd(c:C,kind:"networks"|"sellers",target:string,create=false){
  if(!canOperate(c.get("actor").role)) return c.json({error:"FORBIDDEN"},403);
  const db=c.env.DB,input=await c.req.json();
  let statement:D1PreparedStatement;
  if(kind==="networks"){
    const v=network.parse(input);
    statement=create?db.prepare("INSERT INTO ad_networks VALUES (?,?,?,?,?,?)").bind(target,v.name,v.domain,Number(v.enabled),now(),now())
      :db.prepare("UPDATE ad_networks SET name=?,domain=?,enabled=?,updated_at=? WHERE id=?").bind(v.name,v.domain,Number(v.enabled),now(),target);
  }else{
    const v=seller.parse(input), fields=[v.networkId,v.domain,v.publisherId,v.relationship,v.certification ?? null,Number(v.enabled),Number(v.verified)];
    statement=create?db.prepare("INSERT INTO ad_sellers VALUES (?,?,?,?,?,?,?,?,?,?)").bind(target,...fields,now(),now())
      :db.prepare("UPDATE ad_sellers SET network_id=?,domain=?,publisher_id=?,relationship=?,certification=?,enabled=?,verified=?,updated_at=? WHERE id=?").bind(...fields,now(),target);
  }
  await mutate(c,"ads",create?"create":"update",target,[statement]);
  return c.json({id:target},create?201:200);
}
