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
