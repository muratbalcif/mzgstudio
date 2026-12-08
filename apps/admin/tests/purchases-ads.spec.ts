import { expect, test, type Page } from "@playwright/test";

const prefix = "/api/v1/admin/applications/reflex-rush";
const headers = {
  "Access-Control-Allow-Origin":"http://localhost:5173","Access-Control-Allow-Credentials":"true",
  "Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers":"Content-Type, X-MZG-Request, Idempotency-Key",
};
const player = "4c340103-4621-4cf5-88de-ccfbd99e1301";
const secret = "GPA.3399-SECRET-TOKEN";
const purchase = (id:string,status:string,productId:string) => ({id,playerId:player,productId,platform:"android",transactionId:secret,
  originalTransactionId:secret,status,environment:"PRODUCTION",verifiedAt:"2026-12-07T10:00:00Z",revokedAt:status==="REVOKED"?"2026-12-07T12:00:00Z":null,
  createdAt:"2026-12-07T09:00:00Z",updatedAt:"2026-12-07T10:00:00Z"});
const ids = ["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222","33333333-3333-4333-8333-333333333333"];
const adPolicy = {banner_enabled:true,interstitial_enabled:false,rewarded_continue:true,rewarded_double_score:true,shop_bonus:true,daily_bonus:true,
  placements:["menu_banner","result_continue","result_double_score","shop_bonus","daily_bonus"],rewarded_daily_limits:{shop_bonus:5,daily_bonus:1},
  interstitial_min_completed_runs:3,interstitial_every_n_completed_runs:3,interstitial_min_interval_seconds:120,first_session_grace_runs:2,
  rewarded_cooldown_seconds:60,interstitial_max_per_session:4,interstitial_max_per_day:12,rewarded_max_per_day:8};

type Call = {method:string; path:string; search:string; body:unknown};

async function studio(page:Page, permissions:string[], calls:Call[]) {
  await page.addInitScript(()=>localStorage.setItem("mzg-admin-language","en"));
  await page.route("http://localhost:8787/api/v1/admin/**",async route=>{
    const req=route.request(), url=new URL(req.url()), path=url.pathname;
    if (req.method()==="OPTIONS") return route.fulfill({status:204,headers});
    const local = path.slice(prefix.length);
    if (path.startsWith(prefix) && local!=="/me/permissions") calls.push({method:req.method(),path:local,search:url.search,body:req.postDataJSON()});
    const json = path === prefix+"/me/permissions" ? {role:"SUPER_ADMIN",permissions} :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} :
      local==="/purchases" ? {items:[purchase(ids[0],"GRANTED","coins_small"),purchase(ids[1],"PENDING","remove_ads"),purchase(ids[2],"REVOKED","coins_small")],next_cursor:null} :
      local==="/purchases/reconciliation" ? {stuck_purchases:[purchase(ids[1],"PENDING","remove_ads")],unprocessed_store_notifications:[],
        failed_verifications_24h:[{status:"INVALID",errorCode:"STORE_REJECTED",_count:{_all:2}}]} :
      local===`/purchases/${ids[2]}` ? {purchase:purchase(ids[2],"REVOKED","coins_small"),
        entitlements:[{entitlementId:"coins_small",grantedAt:"2026-12-07T10:00:00Z",revokedAt:"2026-12-07T12:00:00Z",transactionId:secret}],
        verifications:[{status:"VERIFIED",errorCode:null,createdAt:"2026-12-07T10:00:00Z",transactionId:secret}],wallet_ledger:[],retry:"x"} :
      local==="/config/ads" ? {current_version:3,items:[{version:3,status:"PUBLISHED",minClientVersion:"1.4.0",publishedAt:"2026-12-01T09:00:00Z",payload:adPolicy}]} :
      local==="/ads/metrics" ? {policy:{version:3},rewarded:{status:"measured",source:"RewardedAdGrant (AdMob SSV)",items:[
        {reward_type:"shop_bonus",placement:"shop_bonus",status:"GRANTED",count:7,sc:175},{reward_type:"daily_bonus",placement:"daily_bonus",status:"LIMIT_REACHED",count:2,sc:0}]},
        requests:{status:"unavailable"},impressions:{status:"unavailable"},failures:{status:"unavailable"},revenue:{status:"unavailable"}} :
      local==="/economy" ? {rewarded_ads:{rules:{shop_bonus:{amount:25,perDay:5},daily_bonus:{amount:50,perDay:1}}}} :
      local==="/config/ads/drafts" ? {version:4} : {};
    return route.fulfill({status:200,headers,json});
  });
}

test("purchases show measured KPIs, unavailable revenue, and a drawer without store tokens",async({page})=>{
  const calls:Call[] = [];
  await studio(page,["purchases.read"],calls);
  await page.goto("/#apps/reflex-rush/purchases");
  await expect(page.locator(".rr-kpi").filter({hasText:"Successful purchases"})).toContainText("1");
  await expect(page.locator(".rr-kpi").filter({hasText:"Revenue"})).toContainText("Unavailable");
  await expect(page.locator(".rr-kpi").filter({hasText:"Failed grants"})).toContainText("1");
  await expect(page.locator(".rr-kpi").filter({hasText:"Refunds"})).toContainText("1");
  await expect(page.getByRole("link",{name:/Open Studio Purchases/}).first()).toHaveAttribute("href","#purchases");

  await page.locator(".rr-tabs").getByRole("button",{name:"Transactions"}).click();
  await page.getByPlaceholder("Search player, product, status").fill("remove");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByPlaceholder("Search player, product, status").fill("");
  await page.locator("tbody tr").filter({hasText:"Refunded"}).getByRole("button",{name:"Open"}).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toContainText("Verification history");
  await expect(drawer).toContainText("Refunded on");
  await expect(page.getByText(secret)).toHaveCount(0);
  await drawer.getByRole("button",{name:"Close"}).click();

  await page.getByRole("button",{name:/^Filters/}).click();
  await page.getByRole("dialog").getByLabel("Status").selectOption("PENDING");
  await page.getByRole("button",{name:"Apply filters"}).click();
  await expect.poll(()=>calls.some(call=>call.path==="/purchases" && call.search.includes("status=PENDING"))).toBe(true);

  await page.locator(".rr-tabs").getByRole("button",{name:"Reconciliation"}).click();
  await expect(page.locator(".rr-kpi").filter({hasText:"Failed verifications"})).toContainText("2");
  expect(calls.every(call=>call.method==="GET")).toBe(true);
});

test("advertisements separate versions, group placements, and stage an emergency stop as a draft",async({page})=>{
  const calls:Call[] = [];
  await studio(page,["analytics.read","liveconfig.read","liveconfig.ads.write","economy.read","purchases.read"],calls);
  await page.goto("/#apps/reflex-rush/ads");
  await expect(page.locator(".rr-kpi").filter({hasText:"Verified rewards"})).toContainText("7");
  await expect(page.locator(".rr-kpi").filter({hasText:"Failed callbacks"})).toContainText("Unavailable");
  await expect(page.locator(".rr-kpi").filter({hasText:"Published version"}).first()).toContainText("v3");
  await expect(page.locator(".rr-kpi").filter({hasText:"Effective API version"}).first()).toContainText("v3");
  await expect(page.locator(".rr-kpi").filter({hasText:"Device"}).first()).toContainText("Unavailable");
  await expect(page.getByText("server-side verification")).toBeVisible();

  await page.locator(".rr-tabs").getByRole("button",{name:"Placements"}).click();
  const interstitial = page.locator(".rr-block").filter({hasText:"Interstitial"}).first();
  await expect(interstitial.locator("header")).toContainText("Disabled");
  await expect(page.locator(".rr-block").filter({hasText:"Rewarded"}).first()).toContainText("25 SC");

  await page.locator(".rr-tabs").getByRole("button",{name:"Overview"}).click();
  await page.getByRole("button",{name:"Emergency ad stop"}).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toContainText("only after you review and publish");
  await drawer.locator("summary").first().click().catch(()=>undefined);
  await drawer.getByRole("textbox",{name:/note/i}).fill("Bad creative");
  await drawer.getByRole("button",{name:"Review change",exact:true}).click();
  await drawer.getByRole("button",{name:"Confirm change",exact:true}).click();
  await page.getByRole("alertdialog").getByRole("button",{name:"Confirm change",exact:true}).click();
  await expect.poll(()=>calls.find(call=>call.method==="POST")?.path).toBe("/config/ads/drafts");
  const draft = calls.find(call=>call.method==="POST")!;
  expect(draft.body).toMatchObject({payload:{banner_enabled:false,interstitial_enabled:false,placements:[],rewarded_daily_limits:{shop_bonus:0,daily_bonus:0}}});
  expect(calls.filter(call=>call.path.includes("/publish")).length).toBe(0);
});

test("ad viewers without write permission get no policy actions",async({page})=>{
  const calls:Call[] = [];
  await studio(page,["analytics.read","liveconfig.read"],calls);
  await page.goto("/#apps/reflex-rush/ads");
  await expect(page.locator(".rr-kpi").filter({hasText:"Verified rewards"})).toContainText("7");
  await expect(page.getByRole("button",{name:"Emergency ad stop"})).toHaveCount(0);
  await page.locator(".rr-tabs").getByRole("button",{name:"Policy configuration"}).click();
  await expect(page.getByText("can view the ad policy but not change it")).toBeVisible();
  expect(calls.every(call=>call.method==="GET")).toBe(true);
});
