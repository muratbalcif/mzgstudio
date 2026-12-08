import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const prefix = "/api/v1/admin/applications/reflex-rush";
const report = "4c340103-4621-4cf5-88de-ccfbd99e1301";
const run = "0922a903-3812-4ee5-a50a-f12fb7264302";
const player = "dceececb-7be6-4071-ae7a-cddd1a33a965";
const headers = {
  "Access-Control-Allow-Origin":"http://localhost:5173","Access-Control-Allow-Credentials":"true",
  "Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers":"Content-Type, X-MZG-Request, Idempotency-Key",
};

async function studio(page:Page,role:string,permissions:string[],respond:(path:string,method:string,body:unknown,key:string)=>unknown) {
  await page.addInitScript(()=>localStorage.setItem("mzg-admin-language","en"));
  await page.route("http://localhost:8787/api/v1/admin/**",async route=>{
    const request=route.request(), url=new URL(request.url()), path=url.pathname;
    if (request.method()==="OPTIONS") return route.fulfill({status:204,headers});
    const json = path===prefix+"/me/permissions" ? {role,permissions} :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} :
      path.startsWith(prefix) ? respond(path.slice(prefix.length)+url.search,request.method(),request.postDataJSON(),request.headers()["idempotency-key"]) :
      {items:[],total:0,activity:[]};
    return route.fulfill({status:200,headers,json:json ?? {}});
  });
}

async function confirm(page:Page,command:ReturnType<Page["locator"]>) {
  await command.getByRole("button",{name:"Review change",exact:true}).click();
  await command.getByRole("button",{name:"Confirm change",exact:true}).click();
  await page.getByRole("alertdialog").getByRole("button",{name:"Confirm change",exact:true}).click();
}

test("analytics shows cohort maturity, bounded CSV and current and prior values",async({page})=>{
  const requests:string[]=[];
  await studio(page,"ANALYTICS_VIEWER",["analytics.read","dashboard.read"],path=>{
    requests.push(path);
    return {client_reported:{
      activity:{status:"estimated",value:{dau:12,wau:23,mau:40}},
      sessions:{status:"measured",value:{sessions:6,ended:5,average_ms:990}},
      retention:{status:"estimated",value:[{cohort:"2026-12-04",day:1,rate:0.5,size:10,returned:5},
        {cohort:"2026-12-04",day:7,rate:null,size:10,returned:null,private_identifier:player}]},
    },server_verified:{population:{value:{real:30,synthetic:4,active_synthetic:3}}}};
  });
  await page.goto("/#apps/reflex-rush/analytics");
  await expect(page.getByText("Estimated",{exact:true}).first()).toBeVisible();
  await page.getByLabel("Compare prior period").check();
  await page.getByRole("button",{name:"Apply filters",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Previous period comparison"})).toBeVisible();
  await expect.poll(()=>new Set(requests.filter(path=>path.startsWith("/analytics/overview?"))).size).toBeGreaterThanOrEqual(2);
  await page.locator(".rr-tabs").getByRole("button",{name:"Players",exact:true}).click();
  await page.getByRole("button",{name:"Retention cohorts",exact:true}).click();
  await expect(page.getByRole("cell",{name:"50.0%"})).toBeVisible();
  await expect(page.getByRole("cell",{name:"—",exact:true}).first()).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button",{name:"Export aggregate CSV"}).click();
  const csv = await readFile(await (await download).path(),"utf8");
  expect(csv).toContain('"cohort","day","size","returned","rate"');
  expect(csv).not.toContain(player);
  await page.getByRole("link",{name:"Competitive Integrity"}).click();
  await expect(page.getByText("Your Reflex Rush role cannot open this section.")).toBeVisible();
});

test("moderation requires the report ID before resolving and shows scoped evidence",async({page})=>{
  const writes:unknown[]=[];
  let status="IN_REVIEW";
  await studio(page,"MODERATOR",["moderation.read","moderation.write","moderation.warn","players.suspend"],(path,method,body,key)=>{
    if(path.startsWith("/moderation/reports?")) return {items:[{id:report,reviewStatus:status,priority:"HIGH",category:"SUSPECTED_CHEATING"}]};
    if(path.endsWith("/evidence/RUN/"+run)) return {type:"RUN",evidence:{id:run,status:"REVIEW_REQUIRED"}};
    if(path==="/moderation/reports/"+report && method==="PATCH"){writes.push({body,key});status="DISMISSED";return {id:report};}
    if(path==="/moderation/reports/"+report) return {report:{id:report,targetId:player,reviewStatus:status,evidence:[{type:"RUN",id:run}]},
      history:status==="DISMISSED"?[{action:"REPORT_UPDATED",reason:"Fixture reason"}]:[]};
    return {};
  });
  await page.goto("/#apps/reflex-rush/moderation");
  await page.getByRole("button",{name:"Open",exact:true}).first().click();
  await page.getByRole("row").filter({hasText:run}).getByRole("button",{name:"Open"}).click();
  await expect(page.getByText("REVIEW_REQUIRED",{exact:true})).toBeVisible();
  const command=page.locator(".rr-command").filter({hasText:"Resolve report"});
  await command.locator("summary").click();
  await command.getByLabel("Audit reason").fill("Fixture reason");
  await command.getByLabel("Confirmation text").fill(run);
  await command.getByLabel("Status",{exact:true}).selectOption("DISMISSED");
  await command.locator('[name="resolution"]').fill("INSUFFICIENT_EVIDENCE");
  await command.getByRole("button",{name:"Review change",exact:true}).click();
  expect(writes).toHaveLength(0);
  await command.getByLabel("Confirmation text").fill(report);
  await confirm(page,command);
  await expect(page.getByText("Fixture reason",{exact:true})).toBeVisible();
  expect(writes).toEqual([{body:{reason:"Fixture reason",confirm:report,status:"DISMISSED",resolution:"INSUFFICIENT_EVIDENCE"},
    key:expect.stringMatching(/^[a-f0-9-]{36}$/)}]);
});

test("integrity review keeps advisory signals separate from score corrections",async({page})=>{
  const writes:unknown[]=[];
  await studio(page,"MODERATOR",["integrity.read","ranked.read","ranked.review"],(path,method,body)=>{
    if(path.startsWith("/integrity/signals?")) return {items:[{runId:run,code:"ABNORMAL_REACTION",reviewStatus:"PENDING",evidence:{rounds:10}}]};
    if(path==="/runs/"+run) return {run:{id:run,playerId:player,status:"REVIEW_REQUIRED",partition:"ranked"}};
    if(path.endsWith("/review") && method==="POST"){writes.push(body);return {status:"CLEARED"};}
    return {};
  });
  await page.goto("/#apps/reflex-rush/integrity");
  await expect(page.getByText(/Risk signals are advisory/)).toBeVisible();
  await page.getByRole("button",{name:"Open",exact:true}).click();
  await expect(page.getByText("Invalidate score",{exact:true})).toHaveCount(0);
  await expect(page.getByText("Correct RP",{exact:true})).toHaveCount(0);
  const command=page.locator(".rr-command").filter({hasText:"Review signal"});
  await command.locator("summary").click();
  await command.getByLabel("Audit reason").fill("Fixture review");
  await command.locator('[name="decision"]').selectOption("CLEAR");
  await confirm(page,command);
  await expect.poll(()=>writes.length).toBe(1);
  expect(writes[0]).toEqual({code:"ABNORMAL_REACTION",decision:"CLEAR",reason:"Fixture review"});
});

test("economy CSV escapes formulas, drops unexpected fields and caps rows",async({page})=>{
  const rows = Array.from({length:505},(_,index)=>({source:index===0?"=danger":"fixture",kind:"EARN",transactions:1,sc:2,playerId:player}));
  await studio(page,"ANALYTICS_VIEWER",["analytics.read"],()=>({server_verified:{economy:{status:"measured",value:rows}}}));
  await page.goto("/#apps/reflex-rush/analytics");
  await page.getByRole("link",{name:"Analytics",exact:true}).waitFor();
  await page.locator(".rr-tabs").getByRole("button",{name:"Monetization",exact:true}).click();
  await page.getByRole("button",{name:"Economy",exact:true}).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button",{name:"Export aggregate CSV"}).click();
  const csv = await readFile(await (await pending).path(),"utf8");
  expect(csv).toContain(`"'=danger"`);
  expect(csv).not.toContain(player);
  expect(csv.split("\r\n")).toHaveLength(501);
});
