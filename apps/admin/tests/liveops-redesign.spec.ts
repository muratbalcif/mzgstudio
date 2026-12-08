import { expect, test, type Page } from "@playwright/test";

const prefix = "/api/v1/admin/applications/reflex-rush";
const headers = {
  "Access-Control-Allow-Origin":"http://localhost:5173","Access-Control-Allow-Credentials":"true",
  "Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers":"Content-Type, X-MZG-Request, Idempotency-Key",
};
const permissions = ["liveconfig.read","analytics.read","bots.read","dashboard.read","challenges.read"];

/** respond returns a body (200) or [status, body]. */
async function studio(page:Page, respond:(path:string)=>unknown) {
  await page.addInitScript(()=>localStorage.setItem("mzg-admin-language","en"));
  await page.route("http://localhost:8787/api/v1/admin/**",async route=>{
    const req=route.request(), path=new URL(req.url()).pathname;
    if (req.method()==="OPTIONS") return route.fulfill({status:204,headers});
    const result = path === prefix+"/me/permissions" ? {role:"SUPER_ADMIN",permissions} :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} :
      path.startsWith(prefix) ? respond(path.slice(prefix.length)) : {items:[],total:0,activity:[]};
    const [status,json] = Array.isArray(result) ? result : [200,result ?? {}];
    return route.fulfill({status,headers,json});
  });
}

test("mini-game catalog lists registered games, published overrides and unmeasured KPIs",async({page})=>{
  await studio(page,path=>{
    if (path==="/config/minigames") return {current_version:2,catalog:[{id:"tap_target",category:"reaction"},{id:"quick_math",category:"logic"}],
      items:[{version:2,status:"PUBLISHED",publishedAt:"2026-12-01T09:00:00Z",payload:{games:{quick_math:{enabled:false,min_difficulty:6,max_difficulty:10}}}}]};
    if (path.startsWith("/minigames/metrics")) return {source:"verified",abandoned_runs:0,items:[],unavailable:["casual_mode_play_counts"]};
    return {};
  });
  await page.goto("/#apps/reflex-rush/minigames");
  const rows = page.locator("table.rr-wide tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({hasText:"Tap Target"})).toContainText("Active");
  await expect(rows.filter({hasText:"Quick Math"})).toContainText("Inactive");
  await expect(rows.filter({hasText:"Quick Math"})).toContainText("2026-12-01 12:00");
  // Measured zero stays 0; a rate with no data is "Unavailable", never 0%.
  await expect(page.locator(".rr-kpi").filter({hasText:"Abandoned runs"})).toContainText("0");
  await expect(page.locator(".rr-kpi").filter({hasText:"Success rate"})).toContainText("Unavailable");
  await rows.filter({hasText:"Quick Math"}).getByRole("button",{name:"Details"}).click();
  await expect(page.getByRole("dialog",{name:"Quick Math"})).toContainText("No verified plays in this range.");
});

test("mini-game catalog shows merged rules, measured client sync and separate casual telemetry",async({page})=>{
  const row = (id:string,en:string,extra:object) => ({id,name:{en,tr:en},category:"logic",enabled:true,weight:100,modes:["classic","zen"],
    min_difficulty:3,max_difficulty:10,round_durations_ms:[1000,2000],overridden:false,...extra});
  await studio(page,path=>{
    if (path==="/config/minigames") return {current_version:3,
      catalog:[row("tap_target","Tap the Target",{weight:60,overridden:true}),row("quick_math","Quick Math",{enabled:false,overridden:true})],
      items:[{version:3,status:"PUBLISHED",minClientVersion:"1.4.0",publishedAt:"2026-12-01T09:00:00Z",payload:{games:{}}}],
      client_sync:{window_days:7,last_sync_at:"2026-12-07T10:00:00Z",
        applied_versions:[{version:3,players:1,runs:4,last_seen:"2026-12-07T10:00:00Z"},{version:2,players:1,runs:1,last_seen:"2026-12-06T10:00:00Z"}],
        app_versions:[{app_version:"1.4.0",platform:"android",players:1,reporting:1},{app_version:"1.3.0",platform:"ios",players:1,reporting:1}]}};
    if (path.startsWith("/minigames/metrics")) return {source:"verified",abandoned_runs:0,items:[]};
    if (path.startsWith("/analytics/minigames")) return {items:[{game:"tap_target",casual_plays:10,casual_successes:7,casual_abandoned:1,
      casual_success_rate:0.7,casual_abandonment_rate:0.1,casual_p50:412.4,tutorials:2,hints:1,practice_plays:3,competitive_plays:5}]};
    return {};
  });
  await page.goto("/#apps/reflex-rush/minigames");
  const sync = page.getByLabel("Client sync");
  await expect(sync).toContainText("v3");
  await expect(sync).toContainText("applied by 1 of 2 reporting players");
  await expect(sync).toContainText("Partially applied");
  await expect(page.getByLabel("Client compatibility")).toContainText("Outdated clients");
  await expect(page.getByText("Godot client does not yet")).toHaveCount(0);
  const tap = page.locator("table.rr-wide tbody tr").filter({hasText:"Tap the Target"});
  await expect(tap).toContainText("60");
  await tap.getByRole("button",{name:"Details"}).click();
  await expect(page.getByRole("dialog")).toContainText("1 s, 2 s");
  await expect(page.getByRole("dialog")).toContainText("Classic, Zen");
  await page.getByRole("button",{name:"Close"}).click();
  await page.getByRole("button",{name:"Performance"}).click();
  const casual = page.locator(".rr-card").filter({hasText:"Casual play (client telemetry)"});
  await expect(casual.locator(".rr-kpi").filter({hasText:"Play count"})).toContainText("10");
  await expect(casual.locator(".rr-kpi").filter({hasText:"Practice rounds"})).toContainText("3");
  await expect(page.locator(".rr-card").filter({hasText:"Server-verified competitive"})).toBeVisible();
});

test("a load failure shows the API code, request id and retries",async({page})=>{
  let fail = true;
  await studio(page,path=>{
    if (path==="/config/ai") return fail ? [404,{error:{code:"CONFIG_DOMAIN_NOT_FOUND",requestId:"req-123"}}] : {items:[]};
    if (path==="/matchmaking/metrics") return {matches:[],tickets:[],average_matched_search_ms:null,ai_fallback_rate:null};
    return {};
  });
  await page.goto("/#apps/reflex-rush/matchmaking");
  const error = page.locator(".rr-load-error").filter({hasText:"CONFIG_DOMAIN_NOT_FOUND · req-123"});
  await expect(error).toBeVisible();
  await expect(page.locator(".rr-kpi").filter({hasText:"AI matches"})).toContainText("0");
  await expect(page.locator(".rr-kpi").filter({hasText:"Fallback rate"})).toContainText("Unavailable");
  fail = false;
  await error.getByRole("button",{name:"Retry"}).click();
  await expect(page.locator(".rr-load-error")).toHaveCount(0);
});

test("bots are marked synthetic and paginate from the table footer",async({page})=>{
  const bots = Array.from({length:30},(_,index)=>({id:`00000000-0000-4000-8000-${String(index).padStart(12,"0")}`,
    username:`bot_${index}`,publicCode:`B${index}`,skillLevel:"AMATEUR",regionCode:"TR",active:true}));
  await studio(page,path=>{
    if (path==="/bots") return {total:30,active:30,target:40,flags:{}};
    if (path==="/dashboard") return {players:{total:{value:12}}};
    if (path.startsWith("/bots/list")) return {items:bots,next_cursor:null};
    if (path.startsWith("/bots/")) return {...bots[0],scores:[]};
    return {};
  });
  await page.goto("/#apps/reflex-rush/bots");
  await expect(page.locator(".rr-kpi").filter({hasText:"Real players"})).toContainText("12");
  await expect(page.locator("tbody tr")).toHaveCount(25);
  await expect(page.locator("tbody tr").first()).toContainText("Synthetic");
  await page.locator(".rr-pager").getByRole("button",{name:"Next"}).click();
  await expect(page.locator("tbody tr")).toHaveCount(5);
  await page.locator("tbody tr").first().getByRole("button",{name:"Open"}).click();
  await expect(page.getByRole("dialog")).toContainText("never counted in verified rankings");
});
