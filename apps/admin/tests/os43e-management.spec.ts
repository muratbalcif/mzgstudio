import { expect, test, type Page } from "@playwright/test";

const prefix = "/api/v1/admin/applications/reflex-rush";
const id = "4c340103-4621-4cf5-88de-ccfbd99e1301";
const headers = {
  "Access-Control-Allow-Origin":"http://localhost:5173","Access-Control-Allow-Credentials":"true",
  "Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers":"Content-Type, X-MZG-Request, Idempotency-Key",
};
const marketer = ["dashboard.read","analytics.read","liveconfig.read","liveconfig.ads.write","notifications.read","notifications.campaign"];

async function studio(page:Page, respond:(path:string,method:string,body:unknown,key:string)=>unknown, permissions = marketer) {
  await page.addInitScript(()=>localStorage.setItem("mzg-admin-language","en"));
  await page.route("http://localhost:8787/api/v1/admin/**",async route=>{
    const req=route.request(), path=new URL(req.url()).pathname;
    if (req.method()==="OPTIONS") return route.fulfill({status:204,headers});
    const json = path === prefix+"/me/permissions" ? {role:permissions===marketer ? "MARKETING_MANAGER" : "ANALYTICS_VIEWER",permissions} :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} :
      path.startsWith(prefix) ? respond(path.slice(prefix.length),req.method(),req.postDataJSON(),req.headers()["idempotency-key"]) :
      {items:[],total:0,activity:[]};
    return route.fulfill({status:200,headers,json:json ?? {}});
  });
}

async function confirm(page:Page) {
  await page.getByRole("button",{name:"Review change",exact:true}).click();
  await page.getByRole("button",{name:"Confirm change",exact:true}).click();
  await page.getByRole("alertdialog").getByRole("button",{name:"Confirm change",exact:true}).click();
}

test("ad emergency stop uses a validated draft and explicit publish",async({page})=>{
  let draft = false, published = false, restored = false;
  const writes:{path:string;body:unknown;key:string}[]=[];
  await studio(page,(path,method,body,key)=>{
    if(method==="POST") writes.push({path,body,key});
    if(path==="/config/ads/drafts"){draft=true;return {version:3};}
    if(path==="/config/ads/3/publish"){published=true;return {published:{version:3}};}
    if(path==="/config/ads/rollback"){restored=true;return {published:{version:4}};}
    if(path==="/config/ads") return {current_version:restored?4:published?3:2,items:[
      ...(restored?[{version:4,status:"PUBLISHED",payload:{banner_enabled:true}}]:[]),
      ...(draft?[{version:3,status:restored?"SUPERSEDED":published?"PUBLISHED":"DRAFT",payload:{banner_enabled:false,placements:[]}}]:[]),
      {version:2,status:published?"SUPERSEDED":"PUBLISHED",minClientVersion:"1.0.7",payload:{banner_enabled:true}},
    ]};
    if(/^\/config\/ads\/[234]\/preview$/.test(path)) return {valid:true,changes:[{key:"banner_enabled",before:true,after:false}],errors:[]};
    if(path==="/ads/metrics") return {policy:{version:2},rewarded:{items:[{reward_type:"shop_bonus",placement:"rewarded_shop_bonus",status:"GRANTED",count:11,sc:275}]}};
    return {};
  });
  await page.goto("/#apps/reflex-rush/ads");
  await expect(page.getByText("Device-applied version",{exact:true})).toBeVisible();
  await expect(page.getByText("Impressions",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Emergency ad stop"}).first().click();
  await page.getByText("Prepare emergency ad stop",{exact:true}).click();
  await page.getByRole("textbox",{name:"note",exact:true}).fill("Incident fixture");
  await confirm(page);
  await expect(page.getByText("Validation passed",{exact:true})).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0].body).toMatchObject({payload:{banner_enabled:false,interstitial_enabled:false,placements:[],
    rewarded_daily_limits:{shop_bonus:0,daily_bonus:0}}});
  await page.getByText("Publish validated policy",{exact:true}).click();
  await page.locator("details[open]").getByRole("textbox",{name:"Audit reason",exact:true}).fill("Fixture stop");
  await confirm(page);
  await expect(page.getByRole("heading",{name:/Version 3/})).toBeVisible();
  await expect.poll(()=>published).toBe(true);
  await page.getByRole("dialog").getByRole("button",{name:"Close"}).click();
  await page.locator(".rr-tabs").getByRole("button",{name:"Version history"}).click();
  const previous = page.getByRole("row").filter({has:page.getByRole("cell",{name:"2",exact:true})});
  await previous.getByRole("button",{name:"Open",exact:true}).click();
  await page.getByText("Restore this policy as a new version",{exact:true}).click();
  await page.locator("details[open]").getByRole("textbox",{name:"Audit reason",exact:true}).fill("Fixture restore");
  await confirm(page);
  await expect.poll(()=>restored).toBe(true);
  expect(writes.map(row=>row.path)).toEqual(["/config/ads/drafts","/config/ads/3/publish","/config/ads/rollback"]);
  expect(writes[2].body).toEqual({reason:"Fixture restore",to_version:2});
  expect(writes.every(row=>/^[a-f0-9-]{36}$/.test(row.key))).toBeTruthy();
});

test("campaign requires server preview and exact confirmation before activation",async({page})=>{
  let status="SCHEDULED";
  let previews=0;
  const writes:unknown[]=[];
  await studio(page,(path,method,body)=>{
    if(path==="/notifications/campaigns") return [{id,name:"Winter QA",status,enqueued:0,destination:"HOME",audience:{platforms:["ios"]}}];
    if(path.endsWith("/preview")) {previews++;return {id,audience:12,en:{title:"Winter",body:"Play now"},tr:{title:"Kış",body:"Şimdi oyna"}};}
    if(path.endsWith("/status") && method==="POST"){writes.push(body);status="ACTIVE";return {id,status};}
    return {};
  });
  await page.goto("/#apps/reflex-rush/notifications");
  await page.getByRole("button",{name:"Campaigns",exact:true}).click();
  await page.getByRole("button",{name:"Open",exact:true}).click();
  await expect(page.getByText("Activate campaign",{exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"Preview audience",exact:true}).click();
  await expect(page.getByText("Estimated eligible players")).toBeVisible();
  expect(previews).toBe(1);
  await page.getByRole("button",{name:"iOS",exact:true}).click();
  await expect(page.locator(".rr-phone-ios")).toContainText("Play now");
  await page.getByText("Activate campaign",{exact:true}).click();
  await page.locator("details[open]").getByRole("textbox",{name:"Audit reason",exact:true}).fill("Isolated fixture");
  await page.getByLabel("Confirmation text",{exact:true}).fill("wrong");
  await page.getByRole("button",{name:"Review change",exact:true}).click();
  await expect(page.getByRole("alert")).toContainText("Enter the exact season code or campaign name");
  expect(writes).toEqual([]);
  await page.getByLabel("Confirmation text",{exact:true}).fill("Winter QA");
  await confirm(page);
  await expect.poll(()=>writes.length).toBe(1);
  expect(writes[0]).toEqual({reason:"Isolated fixture",confirm:"Winter QA",status:"ACTIVE"});
});

test("analytics-only readers cannot mutate ad policy or campaigns",async({page})=>{
  await studio(page,path=>path==="/config/ads"?{current_version:0,items:[]}:path==="/ads/metrics"?{rewarded:{items:[]}}:{delivery:[],devices:[]},
    ["dashboard.read","liveconfig.read","analytics.read"]);
  await page.goto("/#apps/reflex-rush/ads");
  await expect(page.getByText("Effective API version")).toBeVisible();
  await expect(page.getByText("Create ad policy draft",{exact:true})).toHaveCount(0);
  await page.getByRole("link",{name:"Notifications",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Delivery statuses"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Campaigns",exact:true})).toHaveCount(0);
  await expect(page.getByText("Stop push notifications",{exact:true})).toHaveCount(0);
});

test("campaign wizard sends only supported audience fields and rejects arbitrary text variables",async({page})=>{
  const writes:unknown[]=[];
  await studio(page,(path,method,body)=>{
    if(path!=="/notifications/campaigns") return {};
    if(method==="POST"){writes.push(body);return {id,status:"DRAFT"};}
    return writes.length ? [{id,name:"QA",status:"DRAFT",destination:"HOME"}] : [];
  });
  await page.goto("/#apps/reflex-rush/notifications");
  await page.getByRole("button",{name:"Campaigns",exact:true}).click();
  await page.getByRole("button",{name:"Create campaign draft"}).click();
  await page.getByRole("dialog").locator("summary").filter({hasText:"Create campaign draft"}).click();
  const wizard = page.locator("details[open]");
  await wizard.getByRole("textbox",{name:"Campaign name",exact:true}).fill("QA");
  await wizard.getByRole("textbox",{name:"English title",exact:true}).fill("Hello");
  await wizard.getByRole("textbox",{name:"Turkish title",exact:true}).fill("Merhaba");
  await wizard.getByRole("textbox",{name:"English message",exact:true}).fill("Hello {unsupported}");
  await wizard.getByRole("textbox",{name:"Turkish message",exact:true}).fill("Test");
  await wizard.getByRole("button",{name:"Review change",exact:true}).click();
  await expect(wizard.getByRole("alert")).toContainText("without URLs or template placeholders");
  await wizard.getByRole("textbox",{name:"English message",exact:true}).fill("Device fixture");
  await wizard.getByRole("button",{name:"Audience",exact:true}).click();
  await wizard.getByRole("checkbox",{name:"iOS",exact:true}).check();
  await wizard.getByRole("checkbox",{name:"Turkish",exact:true}).check();
  await wizard.getByRole("spinbutton",{name:"Minimum inactive days",exact:true}).fill("3");
  await wizard.getByRole("spinbutton",{name:"Active within days",exact:true}).fill("30");
  await wizard.getByRole("textbox",{name:"Minimum app version",exact:true}).fill("1.0.7");
  await expect(wizard.getByLabel("Player level")).toHaveCount(0);
  await wizard.getByRole("button",{name:"Schedule",exact:true}).click();
  await wizard.locator('[name="scheduled_at"]').fill("2027-01-01T12:00");
  await confirm(page);
  await expect.poll(()=>writes.length).toBe(1);
  expect(writes[0]).toEqual({name:"QA",title_en:"Hello",title_tr:"Merhaba",body_en:"Device fixture",body_tr:"Test",destination:"HOME",
    audience:{platforms:["ios"],locales:["tr"],inactive_days_min:3,active_within_days:30,min_app_version:"1.0.7"},
    scheduled_at:"2027-01-01T12:00:00Z"});
});
