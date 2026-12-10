import { expect, test, type Page } from "@playwright/test";

const prefix = "/api/v1/admin/applications/reflex-rush";
const headers = {"Access-Control-Allow-Origin":"http://localhost:5173","Access-Control-Allow-Credentials":"true",
  "Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS","Access-Control-Allow-Headers":"Content-Type, X-MZG-Request, Idempotency-Key"};
const ticketId = "11111111-1111-4111-8111-111111111111";
const playerId = "4c340103-4621-4cf5-88de-ccfbd99e1301";
const row = {id:ticketId,category:"PURCHASE",subject:"Coins missing",status:"OPEN",priority:"HIGH",assignee_id:null,player_id:playerId,
  player_code:"OS-ABC234",player_username:"nova",has_unread_reply:false,created_at:"2026-12-09T10:00:00Z",updated_at:"2026-12-09T10:00:00Z"};
const detail = {...row,locale:"tr",diagnostics:{app_version:"1.4.0",platform:"android"},
  player:{id:playerId,public_code:"OS-ABC234",username:"nova",created_at:"2026-11-01T10:00:00Z",deleting:false},
  messages:[{id:"m1",author:"PLAYER",actor_id:null,body:"I bought coins but they never arrived.",created_at:"2026-12-09T10:00:00Z",attachments:[]},
    {id:"m2",author:"INTERNAL",actor_id:"studio-ops",body:"Checking Play console",created_at:"2026-12-09T10:05:00Z",attachments:[]}],
  status_history:[{from:null,to:"OPEN",actor_type:"PLAYER",actor_id:null,reason:null,at:"2026-12-09T10:00:00Z"}],
  audit:[],purchases:[{id:"22222222-2222-4222-8222-222222222222",productId:"coins_small",platform:"android",status:"PENDING",environment:"PRODUCTION",createdAt:"2026-12-09T09:58:00Z"}]};

async function studio(page:Page, items:unknown[], calls:string[], role = "PLAYER_SUPPORT", permissions = ["support.read","support.reply","support.manage"]) {
  await page.addInitScript(()=>localStorage.setItem("mzg-admin-language","en"));
  await page.route("http://localhost:8787/api/v1/admin/**",async route=>{
    const req=route.request(), url=new URL(req.url()), path=url.pathname, local=path.slice(prefix.length);
    if (req.method()==="OPTIONS") return route.fulfill({status:204,headers});
    if (path.startsWith(prefix)) calls.push(req.method()+" "+local+url.search);
    const json = local==="/me/permissions" ? {role,permissions} :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} :
      local==="/support/summary" ? {by_status:{OPEN:items.length,IN_PROGRESS:0,WAITING_FOR_USER:0,RESOLVED:0,CLOSED:0},unassigned_open:items.length,urgent_open:0} :
      local==="/support/tickets" ? {items:url.searchParams.get("q")==="zzz" ? [] : items,next_cursor:null} :
      local===`/support/tickets/${ticketId}` ? detail :
      local===`/support/tickets/${ticketId}/reply` ? {...detail,status:"WAITING_FOR_USER"} : {};
    return route.fulfill({status:200,headers,json});
  });
}

test("support tickets: KPIs, table, conversation drawer, reconciliation and reply", async({page})=>{
  const calls:string[] = [];
  await studio(page,[row],calls);
  await page.goto("/#apps/reflex-rush/support");
  await expect(page.locator(".rr-kpi").filter({hasText:"Unassigned open"})).toContainText("1");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("nova");
  await page.locator("tbody tr").getByRole("button",{name:"Open"}).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toContainText("I bought coins but they never arrived.");
  await expect(drawer.locator(".rr-msg-internal")).toContainText("Checking Play console");
  await expect(drawer).toContainText("Purchase reconciliation");
  await expect(drawer).toContainText("coins_small");
  await drawer.locator("textarea[name=body], input[name=body]").first().fill("Thanks, we are checking.");
  await drawer.getByRole("button",{name:"Review change"}).first().click();
  await drawer.getByRole("button",{name:"Confirm change"}).first().click();
  await page.getByRole("alertdialog").getByRole("button",{name:"Confirm change"}).click();
  await expect.poll(()=>calls.some(call=>call.startsWith(`POST /support/tickets/${ticketId}/reply`))).toBe(true);
});

test("search with no results and an empty queue explain themselves", async({page})=>{
  await studio(page,[row],[]);
  await page.goto("/#apps/reflex-rush/support");
  await page.getByPlaceholder("Search subject, player code, username or id").fill("zzz");
  await page.getByPlaceholder("Search subject, player code, username or id").press("Enter");
  await expect(page.getByText("No tickets match these filters")).toBeVisible();
  await page.getByRole("button",{name:"Clear filters"}).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
});

test("roles without support.read do not see tickets", async({page})=>{
  await studio(page,[row],[],"ANALYTICS_VIEWER",["analytics.read"]);
  await page.goto("/#apps/reflex-rush/support");
  await expect(page.locator("tbody tr")).toHaveCount(0);
});
