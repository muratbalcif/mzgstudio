import { expect, test, type Page } from "@playwright/test";

const prefix = "/api/v1/admin/applications/reflex-rush";
const headers = {
  "Access-Control-Allow-Origin":"http://localhost:5173","Access-Control-Allow-Credentials":"true",
  "Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers":"Content-Type, X-MZG-Request, Idempotency-Key",
};
const settings = {kill_switch_active:false,worker_enabled:true,retention_days:[2,5,10,30],
  frequency:{max_daily_reminders:2,max_weekly_engagement:5,min_interval_hours:6},quiet_hours_default_minutes:{start:1320,end:540}};
const metrics = (reasons:boolean) => ({sent:0,opened:0,devices:[{platform:"android",permission:"granted",count:3}],delivery:[
  {kind:"SEASON_STARTED",event:"SKIPPED",count:5,...(reasons?{reason:"NO_DEVICE"}:{})},
  {kind:"DUEL_COMPLETED",event:"SKIPPED",count:2,...(reasons?{reason:"QUIET_HOURS"}:{})},
  {kind:"friend_request",event:"SKIPPED",count:5,...(reasons?{reason:"NO_VALID_TOKEN"}:{})}]});
type Call = {method:string; path:string; body:unknown};

async function studio(page:Page, permissions:string[], calls:Call[], reasons = true) {
  await page.addInitScript(()=>localStorage.setItem("mzg-admin-language","en"));
  await page.route("http://localhost:8787/api/v1/admin/**",async route=>{
    const req=route.request(), url=new URL(req.url()), path=url.pathname, local=path.slice(prefix.length);
    if (req.method()==="OPTIONS") return route.fulfill({status:204,headers});
    if (path.startsWith(prefix) && local!=="/me/permissions") calls.push({method:req.method(),path:local,body:req.postDataJSON()});
    const json = path === prefix+"/me/permissions" ? {role:"SUPER_ADMIN",permissions} :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} :
      local==="/notifications/settings" ? settings : local==="/notifications/metrics" ? metrics(reasons) :
      local==="/notifications/campaigns" ? [{id:"c1",name:"Weekend",status:"ACTIVE",enqueued:10}] :
      local==="/notifications/kill-switch" ? {active:true} : {};
    return route.fulfill({status:200,headers,json});
  });
}

const all = ["notifications.read","notifications.campaign","notifications.killswitch","analytics.read"];

test("overview separates provider acceptance from device delivery and formats quiet hours",async({page})=>{
  const calls:Call[] = [];
  await studio(page,all,calls);
  await page.goto("/#apps/reflex-rush/notifications");
  await expect(page.locator(".rr-kpi").filter({hasText:"Active listed campaigns"})).toContainText("1");
  await expect(page.locator(".rr-kpi").filter({hasText:"Provider-accepted"})).toContainText("0");
  await expect(page.locator(".rr-kpi").filter({hasText:"Provider-accepted"})).toContainText("not confirmed on device");
  await expect(page.locator(".rr-kpi").filter({hasText:"Skipped sends"})).toContainText("12");
  await expect(page.locator(".rr-kpi").filter({hasText:"Device delivery"})).toContainText("Unavailable");
  await expect(page.locator(".rr-block").filter({hasText:"Delivery policy"})).toContainText("22:00–09:00");
  await expect(page.getByText("1320")).toHaveCount(0);

  await page.locator(".rr-tabs").getByRole("button",{name:"Delivery logs"}).click();
  await expect(page.locator("tbody tr").filter({hasText:"SEASON_STARTED"})).toContainText("No registered device");
  await expect(page.locator("tbody tr").filter({hasText:"friend_request"})).toContainText("No valid push token");
  expect(calls.every(call=>call.method==="GET")).toBe(true);
});

test("delivery logs say when the backend does not report reasons",async({page})=>{
  await studio(page,all,[],false);
  await page.goto("/#apps/reflex-rush/notifications");
  await page.locator(".rr-tabs").getByRole("button",{name:"Delivery logs"}).click();
  await expect(page.getByText("does not report skip reasons")).toBeVisible();
});
