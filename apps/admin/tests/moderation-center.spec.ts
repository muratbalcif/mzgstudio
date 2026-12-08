import { expect, test, type Page } from "@playwright/test";

const prefix = "/api/v1/admin/applications/reflex-rush";
const headers = {"Access-Control-Allow-Origin":"http://localhost:5173","Access-Control-Allow-Credentials":"true",
  "Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS","Access-Control-Allow-Headers":"Content-Type, X-MZG-Request, Idempotency-Key"};
const target = "4c340103-4621-4cf5-88de-ccfbd99e1301";
const rows = [
  {id:"11111111-1111-4111-8111-111111111111",targetId:target,target:{publicCode:"RR-7",profile:{displayName:"Nova"}},category:"CHEATING",priority:"URGENT",reviewStatus:"PENDING",assignedTo:null,createdAt:"2026-12-07T10:00:00Z"},
  {id:"22222222-2222-4222-8222-222222222222",targetId:target,target:{publicCode:"RR-7",profile:{displayName:"Nova"}},category:"NAME",priority:"LOW",reviewStatus:"DISMISSED",assignedTo:"mod-1",createdAt:"2026-12-06T10:00:00Z"},
];

async function studio(page:Page, items:typeof rows, calls:string[]) {
  await page.addInitScript(()=>localStorage.setItem("mzg-admin-language","en"));
  await page.route("http://localhost:8787/api/v1/admin/**",async route=>{
    const req=route.request(), url=new URL(req.url()), path=url.pathname, local=path.slice(prefix.length);
    if (req.method()==="OPTIONS") return route.fulfill({status:204,headers});
    if (path.startsWith(prefix)) calls.push(req.method()+" "+local+url.search);
    const status=url.searchParams.get("status"), priority=url.searchParams.get("priority");
    const json = local==="/me/permissions" ? {role:"MODERATOR",permissions:["moderation.read"]} :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} :
      local==="/moderation/reports" ? {items:items.filter(row=>(!status||row.reviewStatus===status)&&(!priority||row.priority===priority)),next_cursor:null} :
      local==="/moderation/appeals" ? {items:[]} :
      local===`/moderation/reports/${rows[0].id}` ? {report:{...rows[0],detail:"Impossible reaction times",evidence:[]},notes:[],history:[],target_report_count:2,target_suspensions:[]} : {};
    return route.fulfill({status:200,headers,json});
  });
}

test("moderation center shows measured KPIs, separates queue and resolved, and opens a detail drawer",async({page})=>{
  const calls:string[] = [];
  await studio(page,rows,calls);
  await page.goto("/#apps/reflex-rush/moderation");
  await expect(page.locator(".rr-kpi").filter({hasText:"Pending reports"})).toContainText("1");
  await expect(page.locator(".rr-kpi").filter({hasText:"High priority"})).toContainText("1");
  await expect(page.locator(".rr-kpi").filter({hasText:"Pending appeals"})).toContainText("0");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("Nova");
  await page.locator("tbody tr").getByRole("button",{name:"Open"}).click();
  await expect(page.getByRole("dialog")).toContainText("Impossible reaction times");
  await page.getByRole("dialog").getByRole("button",{name:"Close"}).first().click();
  await page.locator(".rr-tabs").getByRole("button",{name:"Resolved"}).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByPlaceholder("Search player, category or report ID").fill("zzz");
  await expect(page.getByText("No reports match these filters")).toBeVisible();
  await page.getByRole("button",{name:"Clear filters"}).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  expect(calls.every(call=>call.startsWith("GET"))).toBe(true);
});

test("an empty queue explains itself instead of showing a blank table",async({page})=>{
  await studio(page,[],[]);
  await page.goto("/#apps/reflex-rush/moderation");
  await expect(page.getByText("No reports",{exact:true})).toBeVisible();
  await expect(page.locator(".rr-kpi").filter({hasText:"Pending reports"})).toContainText("0");
});
