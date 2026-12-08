import { expect, test, type Page } from "@playwright/test";

const prefix = "/api/v1/admin/applications/reflex-rush";
const headers = {
  "Access-Control-Allow-Origin":"http://localhost:5173","Access-Control-Allow-Credentials":"true",
  "Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers":"Content-Type, X-MZG-Request, Idempotency-Key",
};
const economy = {
  daily_challenge:{completion_sc:50,streak_milestones:[{streak:3,sc:50,claim_id:"streak:3"},{streak:7,sc:150,claim_id:"streak:7"}]},
  season_rewards_default:{min_verified_matches:10,by_league:{bronze:{sc:100,cosmetics:["season_01_participant_badge"]},legend:{sc:2500,cosmetics:[]}}},
  duel_rewards:{completionSc:10,victoryBonusSc:15,drawBonusSc:5,dailyRewardedDuels:5},
  rewarded_ads:{rules:{shop_bonus:{amount:25,perDay:5},daily_bonus:{amount:50,perDay:1}},currency_rewards_per_day:5,
    live_policy:{version:3,published_at:"2026-12-01T09:00:00Z",payload:{banner_enabled:true}}},
  admin_limits:{large_grant_sc:5000,max_grant_sc:100000},
  env_limits:{large_grant_sc:5000,max_grant_sc:100000},
  live_policy:{version:0,payload:{},published_at:null},
};
const cosmetic = {id:"frame_neon",category:"frame",rarity:"EPIC",titleKey:"COSMETIC_FRAME_NEON",descriptionKey:"x",unlockPolicy:"PURCHASE",
  priceSc:400,requiredPlayerLevel:1,availabilityPolicy:"ALWAYS",catalogVersion:7,enabled:true,sortOrder:2};

type Call = {method:string; path:string; search:string; body:unknown; key?:string};

async function studio(page:Page, permissions:string[], calls:Call[]) {
  await page.addInitScript(()=>localStorage.setItem("mzg-admin-language","en"));
  await page.route("http://localhost:8787/api/v1/admin/**",async route=>{
    const req=route.request(), url=new URL(req.url()), path=url.pathname;
    if (req.method()==="OPTIONS") return route.fulfill({status:204,headers});
    const local = path.slice(prefix.length);
    if (path.startsWith(prefix) && local!=="/me/permissions") calls.push({method:req.method(),path:local,search:url.search,
      body:req.postDataJSON(),key:req.headers()["idempotency-key"]});
    const json = path === prefix+"/me/permissions" ? {role:"ECONOMY_MANAGER",permissions} :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} :
      local==="/economy" ? economy :
      local==="/config/economy" ? {current_version:0,items:[{version:1,status:"DRAFT",note:"",payload:{daily_completion_sc:80}}]} :
      local==="/config/economy/drafts" ? {version:1,status:"DRAFT"} :
      local==="/config/economy/1/preview" ? {valid:true,errors:[],changes:[{key:"daily_completion_sc",before:null,after:80}]} :
      local==="/economy/cosmetics" ? {items:[cosmetic,{...cosmetic,id:"skin_ice",category:"skin",rarity:"COMMON",titleKey:"COSMETIC_SKIN_ICE",enabled:false}],bundles:[]} :
      local==="/economy/cosmetics/frame_neon" ? {...cosmetic,priceSc:450,catalogVersion:8} :
      local==="/economy/transactions" ? {items:[
        {id:"daily:1",playerId:"4c340103-4621-4cf5-88de-ccfbd99e1301",transactionType:"EARN",amount:50,sourceType:"DAILY_CHALLENGE",sourceId:"d1",
          synchronizationStatus:"SERVER_CONFIRMED",createdAt:"2026-12-07T10:00:00Z",currencyCode:"SC"},
        {id:"purchase:1",playerId:"4c340103-4621-4cf5-88de-ccfbd99e1301",transactionType:"SPEND",amount:400,sourceType:"COSMETIC",sourceId:"frame_neon",
          synchronizationStatus:"SERVER_CONFIRMED",createdAt:"2026-12-07T09:00:00Z",currencyCode:"SC"}],next_cursor:null} :
      local==="/analytics/overview" ? {server_verified:{economy:{status:"measured",source:"Server-confirmed SC ledger",value:[
        {source:"DAILY_CHALLENGE",kind:"EARN",transactions:4,sc:200},{source:"COSMETIC",kind:"SPEND",transactions:1,sc:400},
        {source:"ADMIN_CORRECTION",kind:"DEBIT",transactions:1,sc:30}]}}} : {};
    return route.fulfill({status:200,headers,json});
  });
}

test("economy shows reward rules, edits a cosmetic with its catalog version, and filters the ledger",async({page})=>{
  const calls:Call[] = [];
  await studio(page,["economy.read","economy.catalog.write","analytics.read"],calls);
  await page.goto("/#apps/reflex-rush/economy");
  await expect(page.locator(".rr-kpi").filter({hasText:"Daily challenge"})).toContainText("50 SC");
  await expect(page.locator(".rr-block").filter({hasText:"Duel rewards"})).toContainText("15 SC");
  const season = page.locator(".rr-block").filter({hasText:"Season rewards"});
  await expect(season).toContainText("season_01_participant_badge");
  await expect(season).toContainText("Backend managed");
  await expect(season).toContainText("Active seasons keep the rules");
  // Claim keys stay out of the rule view.
  await expect(page.getByText("streak:3")).toHaveCount(0);

  await page.getByRole("button",{name:"Cosmetic catalog"}).click();
  await page.getByPlaceholder("Search cosmetics").fill("ice");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByPlaceholder("Search cosmetics").fill("");
  await page.locator("tbody tr").filter({hasText:"400 SC"}).first().getByRole("button",{name:"Open"}).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("frame_neon",{exact:true}).filter({visible:true})).toHaveCount(0);
  const command = drawer.locator(".rr-command").filter({hasText:"Edit price and availability"});
  await command.locator("summary").click();
  await command.getByRole("spinbutton",{name:/price/i}).fill("450");
  await command.getByRole("textbox",{name:"Audit reason"}).fill("Holiday price");
  await command.getByRole("button",{name:"Review change",exact:true}).click();
  await command.getByRole("button",{name:"Confirm change",exact:true}).click();
  await page.getByRole("alertdialog").getByRole("button",{name:"Confirm change",exact:true}).click();
  await expect.poll(()=>calls.find(call=>call.method==="PATCH")).toBeTruthy();
  const patch = calls.find(call=>call.method==="PATCH")!;
  expect(patch.path).toBe("/economy/cosmetics/frame_neon");
  expect(patch.body).toMatchObject({expected_catalog_version:7,price_sc:450,reason:"Holiday price"});
  expect(patch.key?.length).toBeGreaterThanOrEqual(8);
  await page.getByRole("button",{name:"Close"}).click();

  await page.getByRole("button",{name:"Transactions"}).click();
  await expect(page.locator("tbody tr").filter({hasText:"Spent"})).toContainText("−400 SC");
  await page.getByRole("button",{name:/^Filters/}).click();
  await page.getByLabel("Source").fill("COSMETIC");
  await page.getByRole("button",{name:"Apply filters"}).click();
  await expect.poll(()=>calls.some(call=>call.path==="/economy/transactions" && call.search.includes("source_type=COSMETIC"))).toBe(true);

  await page.locator(".rr-tabs").getByRole("button",{name:"Analytics",exact:true}).click();
  await expect(page.locator(".rr-kpi").filter({hasText:"SC issued"})).toContainText("200 SC");
  await expect(page.locator(".rr-kpi").filter({hasText:"SC spent"})).toContainText("430 SC");
  await expect(page.locator(".rr-kpi").filter({hasText:"Net circulation"})).toContainText("-230 SC");
  expect(calls.filter(call=>call.method!=="GET").length).toBe(1);
});

test("viewers without catalog writes cannot edit cosmetics",async({page})=>{
  const calls:Call[] = [];
  await studio(page,["economy.read"],calls);
  await page.goto("/#apps/reflex-rush/economy");
  await page.getByRole("button",{name:"Cosmetic catalog"}).click();
  await page.locator("tbody tr").first().getByRole("button",{name:"Open"}).click();
  await expect(page.getByRole("dialog")).toContainText("can view the catalog but not edit it");
  expect(calls.every(call=>call.method==="GET")).toBe(true);
});

test("economy managers draft and publish reward amounts through the economy policy",async({page})=>{
  const calls:Call[] = [];
  await studio(page,["economy.read","liveconfig.read","liveconfig.economy.write"],calls);
  await page.goto("/#apps/reflex-rush/economy");
  await expect(page.locator(".rr-block").filter({hasText:"Duel rewards"})).toContainText("Remotely editable");
  await page.locator(".rr-tabs").getByRole("button",{name:"Configuration"}).click();
  await page.getByRole("button",{name:"Edit economy policy"}).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("spinbutton",{name:"Daily challenge reward (SC)"}).fill("80");
  await drawer.getByRole("spinbutton",{name:"7-day streak (SC)"}).fill("200");
  await drawer.getByRole("button",{name:"Review change",exact:true}).click();
  await drawer.getByRole("button",{name:"Confirm change",exact:true}).click();
  await page.getByRole("alertdialog").getByRole("button",{name:"Confirm change",exact:true}).click();
  await expect.poll(()=>calls.find(call=>call.path==="/config/economy/drafts")).toBeTruthy();
  const draft = calls.find(call=>call.path==="/config/economy/drafts")!;
  expect(draft.body).toMatchObject({payload:{daily_completion_sc:80,streak_milestones:{"3":50,"7":200},admin_max_grant_sc:100000}});
  await expect(page.getByRole("dialog")).toContainText("Validation passed");
  expect(calls.some(call=>call.path.endsWith("/publish"))).toBe(false);
});
