import { expect, test } from "@playwright/test";

const prefix = "/api/v1/admin/applications/reflex-rush";
const headers = {"Access-Control-Allow-Origin":"http://localhost:5173","Access-Control-Allow-Credentials":"true",
  "Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS","Access-Control-Allow-Headers":"Content-Type, X-MZG-Request, Idempotency-Key"};

test("analytics groups views, keeps bots separate, and never shows unmeasured activity as zero",async({page})=>{
  const requests:string[] = [];
  await page.addInitScript(()=>localStorage.setItem("mzg-admin-language","en"));
  await page.route("http://localhost:8787/api/v1/admin/**",async route=>{
    const req=route.request(), url=new URL(req.url()), path=url.pathname;
    if (req.method()==="OPTIONS") return route.fulfill({status:204,headers});
    if (path.startsWith(prefix+"/analytics")) requests.push(path.slice(prefix.length)+url.search);
    const json = path===prefix+"/me/permissions" ? {role:"ANALYTICS_VIEWER",permissions:["analytics.read"]} :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} :
      path===prefix+"/analytics/overview" ? {client_reported:{activity:{status:"unavailable",value:null},sessions:{status:"unavailable",value:null}},
        server_verified:{population:{status:"measured",value:{real:17,synthetic:100,active_synthetic:100}}}} : {};
    return route.fulfill({status:200,headers,json});
  });
  await page.goto("/#apps/reflex-rush/analytics");
  const tabs = page.locator(".rr-tabs").getByRole("button");
  await expect(tabs).toHaveText(["Overview","Players","Engagement","Gameplay","Monetization"]);
  await expect(page.locator(".rr-kpi").filter({hasText:"DAU"})).toContainText("Unavailable");
  await expect(page.locator(".rr-kpi").filter({hasText:"DAU"})).not.toContainText(/\b0\b/);
  await expect(page.locator(".rr-card").filter({hasText:"Real players"}).locator(".rr-kpi")).toContainText("17");
  const bots = page.locator(".rr-card").filter({hasText:"Bots (synthetic)"});
  await expect(bots.locator(".rr-kpi")).toHaveCount(2);
  await expect(bots).toContainText("100");
  await expect(page.getByText("No activity trend is shown")).toBeVisible();

  await page.getByRole("button",{name:/^Filters/}).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("dialog").getByRole("button",{name:"Apply filters"}).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await tabs.filter({hasText:"Players"}).click();
  await expect(page.locator(".rr-subtabs").getByRole("button")).toHaveCount(3);
});
