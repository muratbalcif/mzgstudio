import { expect, test, type Page } from "@playwright/test";

const prefix = "/api/v1/admin/applications/reflex-rush";
const headers = {"Access-Control-Allow-Origin":"http://localhost:5173","Access-Control-Allow-Credentials":"true",
  "Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS","Access-Control-Allow-Headers":"Content-Type, X-MZG-Request, Idempotency-Key"};
const run = "11111111-1111-4111-8111-111111111111";
const player = "4c340103-4621-4cf5-88de-ccfbd99e1301";
type Call = {method:string;path:string;body:unknown};

async function studio(page:Page, permissions:string[], calls:Call[]) {
  await page.addInitScript(()=>localStorage.setItem("mzg-admin-language","en"));
  await page.route("http://localhost:8787/api/v1/admin/**",async route=>{
    const req=route.request(), url=new URL(req.url()), path=url.pathname, local=path.slice(prefix.length);
    if (req.method()==="OPTIONS") return route.fulfill({status:204,headers});
    if (path.startsWith(prefix) && local!=="/me/permissions") calls.push({method:req.method(),path:local,body:req.postDataJSON()});
    const json = local==="/me/permissions" ? {role:"SUPER_ADMIN",permissions} :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} :
      local==="/integrity/signals" ? {items:[{runId:run,code:"ABNORMAL_REACTION",reviewStatus:"PENDING",createdAt:"2026-12-07T10:00:00Z",
        evidence:{p50_ms:95},run:{status:"REVIEW_REQUIRED",playerId:player,issuedAt:"2026-12-07T09:59:00Z",partition:"classic:2026-W49"}}],next_cursor:null} :
      local==="/runs" ? {items:url.searchParams.get("status")==="REVIEW_REQUIRED" ? [{id:run,playerId:player,status:"REVIEW_REQUIRED",issuedAt:"2026-12-07T09:59:00Z",partition:"classic:2026-W49"}] : [],next_cursor:null} :
      local===`/runs/${run}` ? {run:{id:run,playerId:player,status:"REVIEW_REQUIRED",partition:"classic:2026-W49",score:{score:4200},evidence:{reaction_ms:[95,101]}}} :
      local==="/integrity/reward-activity" ? {status:"measured",items:[]} :
      local==="/leaderboards/refresh" ? {refreshed:[]} : {};
    return route.fulfill({status:200,headers,json});
  });
}

test("fair play center shows measured KPIs, an advisory detail drawer and a confirmed leaderboard refresh",async({page})=>{
  const calls:Call[] = [];
  await studio(page,["integrity.read","ranked.read","ranked.review","ranked.correct"],calls);
  await page.goto("/#apps/reflex-rush/integrity");
  await expect(page.locator(".rr-kpi").filter({hasText:"Risk signals"})).toContainText("1");
  await expect(page.locator(".rr-kpi").filter({hasText:"Runs awaiting review"})).toContainText("1");
  await expect(page.locator(".rr-kpi").filter({hasText:"Reviewed cases"})).toContainText("0");
  await expect(page.locator(".rr-kpi").filter({hasText:"Reward limit signals"})).toContainText("0");
  await expect(page.locator("tbody tr")).toContainText("Classic");
  await page.locator("tbody tr").getByRole("button",{name:"Open"}).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toContainText("advisory");
  await expect(drawer).toContainText("4200");
  await drawer.getByRole("button",{name:"Close"}).first().click();
  await page.locator(".rr-tabs").getByRole("button",{name:"Reward limits"}).click();
  await expect(page.getByText("No records in this period")).toBeVisible();

  await page.getByRole("button",{name:"Refresh ranked leaderboards"}).first().click();
  const modal = page.getByRole("dialog");
  await modal.getByRole("textbox",{name:"Audit reason"}).fill("Resolved incident");
  await modal.getByRole("button",{name:"Review change",exact:true}).click();
  await modal.getByRole("button",{name:"Confirm change",exact:true}).click();
  await page.getByRole("alertdialog").getByRole("button",{name:"Confirm change",exact:true}).click();
  await expect.poll(()=>calls.find(call=>call.method==="POST")?.path).toBe("/leaderboards/refresh");
  expect(calls.filter(call=>call.method==="POST")).toHaveLength(1);
});

test("integrity readers without refresh permission see no refresh action",async({page})=>{
  await studio(page,["integrity.read"],[]);
  await page.goto("/#apps/reflex-rush/integrity");
  await expect(page.locator(".rr-kpi").filter({hasText:"Risk signals"})).toContainText("1");
  await expect(page.getByRole("button",{name:"Refresh ranked leaderboards"})).toHaveCount(0);
  await expect(page.locator(".rr-kpi").filter({hasText:"Runs awaiting review"})).toContainText("Unavailable");
});
