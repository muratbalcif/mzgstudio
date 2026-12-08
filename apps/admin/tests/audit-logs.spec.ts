import { expect, test, type Page } from "@playwright/test";

const prefix = "/api/v1/admin/applications/reflex-rush";
const headers = {"Access-Control-Allow-Origin":"http://localhost:5173","Access-Control-Allow-Credentials":"true",
  "Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS","Access-Control-Allow-Headers":"Content-Type, X-MZG-Request, Idempotency-Key"};
const row = (id:string,action:string,extra:object={}) => ({id,actorId:"owner@example.test",actorRole:"SUPER_ADMIN",action,targetType:"PLAYER",
  targetId:"4c340103-4621-4cf5-88de-ccfbd99e1301",previousState:null,newState:null,reason:null,requestId:"req-123",outcome:"SUCCESS",createdAt:"2026-12-07T10:00:00Z",...extra});

async function studio(page:Page, calls:string[], first:object[]) {
  await page.addInitScript(()=>localStorage.setItem("mzg-admin-language","tr"));
  await page.route("http://localhost:8787/api/v1/admin/**",async route=>{
    const req=route.request(), url=new URL(req.url()), path=url.pathname, local=path.slice(prefix.length);
    if (req.method()==="OPTIONS") return route.fulfill({status:204,headers});
    if (path.startsWith(prefix) && local!=="/me/permissions") calls.push(req.method()+" "+local+url.search);
    const cursor = url.searchParams.get("cursor");
    const json = local==="/me/permissions" ? {role:"SUPER_ADMIN",permissions:["audit.read"]} :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} :
      local==="/audit" ? (cursor ? {items:[row("page-2","SEASON_SCHEDULED")],next_cursor:null} : {items:first,next_cursor:first.length ? "cursor-secret-1" : null}) : {};
    return route.fulfill({status:200,headers,json});
  });
}

test("audit logs show readable Turkish actions, a detail drawer and footer paging without exposing cursors",async({page})=>{
  const calls:string[] = [];
  const many = Array.from({length:30},(_,index)=>row("r"+index,"CONFIG_PUBLISHED"));
  await studio(page,calls,[row("pii","PLAYER_VIEWED_PII",{reason:"Destek talebi",previousState:{status:"ACTIVE"},newState:{status:"SUSPENDED"}}),...many]);
  await page.goto("/#apps/reflex-rush/audit");
  await expect(page.locator("tbody tr").first()).toContainText("Oyuncunun kişisel verilerini görüntüledi");
  await expect(page.getByText("PLAYER_VIEWED_PII",{exact:true})).toHaveCount(0);
  await expect(page.locator(".rr-kpi")).toHaveCount(0);
  await expect(page.getByText("cursor-secret-1")).toHaveCount(0);
  await expect(page.getByRole("button",{name:/Sil|Düzenle|Delete|Edit/})).toHaveCount(0);

  await page.locator("tbody tr").first().getByRole("button").click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toContainText("Destek talebi");
  await expect(drawer).toContainText("SUSPENDED");
  await drawer.locator("summary").click();
  await expect(drawer).toContainText("req-123");
  await drawer.getByRole("button",{name:"Kapat"}).first().click();

  await page.getByRole("button",{name:"Sonraki"}).click();
  await expect.poll(()=>calls.some(call=>call.includes("cursor=cursor-secret-1"))).toBe(true);
  await expect(page.locator("tbody tr").filter({hasText:"Sezonu zamanladı"})).toHaveCount(1);
  expect(calls.every(call=>call.startsWith("GET"))).toBe(true);
});

test("an empty audit period says so",async({page})=>{
  await studio(page,[],[]);
  await page.goto("/#apps/reflex-rush/audit");
  await expect(page.getByText("Bu dönemde denetim kaydı yok")).toBeVisible();
});
