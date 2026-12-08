import { expect, test } from "@playwright/test";

const id = "4c340103-4621-4cf5-88de-ccfbd99e1301";
const player = { id, username: "neon", public_code: "OS-QW2345", status: "active" };
const season = { id, code: "season_01", season_number: 1, status: "ACTIVE", starts_at: "2026-12-01T00:00:00Z", ends_at: "2027-01-10T00:00:00Z" };
const headers = {
  "Access-Control-Allow-Origin": "http://localhost:5173", "Access-Control-Allow-Credentials": "true",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, X-MZG-Request, Idempotency-Key",
};
const prefix = "/api/v1/admin/applications/reflex-rush";

test("loads real-route season data and honest metrics without automatic writes", async ({ page, isMobile }) => {
  const writes: string[] = [];
  await page.addInitScript(() => localStorage.setItem("mzg-admin-language", "en"));
  await page.route("http://localhost:8787/api/v1/admin/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") writes.push(path);
    const data = path === prefix + "/me/permissions" ? {role:"ANALYTICS_VIEWER",permissions:["dashboard.read","seasons.read","bots.read"]} :
      path === prefix + "/seasons" ? {items:[season]} :
      path === prefix + "/seasons/" + id ? {season, rewards:{GRANTED:0}} :
      path === prefix + "/health" ? {db:"ok"} :
      path === prefix + "/dashboard" ? {players:{total:{value:7,status:"measured"}}, activity:{
        dau:{value:3,status:"estimated"}, average_session_duration:{value:null,status:"unavailable"},
      }} : path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} : {items:[],total:0,activity:[]};
    await route.fulfill({status:200,json:data,headers});
  });
  await page.goto("/#apps");
  await page.getByRole("link", {name:"Reflex Rush"}).click();
  await expect(page.getByText("Estimated", {exact:true})).toBeVisible();
  await expect(page.getByText("Unavailable", {exact:true})).toBeVisible();
  await expect(page.getByText("Measured", {exact:true})).toBeVisible();
  await page.getByRole("link", {name:"Seasons",exact:true}).click();
  await expect(page.getByRole("heading", {name:"Current season"})).toBeVisible();
  await expect(page.getByRole("cell", {name:"season_01"})).toBeVisible();
  await expect(page.getByText(/Create season/)).toHaveCount(0);
  await page.getByRole("button", {name:"Open",exact:true}).first().click();
  await expect(page.getByRole("heading", {name:/season_01/})).toBeVisible();
  await page.getByRole("link", {name:"Bots",exact:true}).click();
  await expect(page.getByText(/Synthetic accounts are separate/)).toBeVisible();
  await expect(page.getByText("Create policy draft",{exact:true})).toHaveCount(0);
  await page.getByRole("link", {name:"Mini Games",exact:true}).click();
  await expect(page).toHaveURL(/minigames/);
  // The client does consume remote mini-game config (OS-43D); the old hardcoded warning must not return.
  await expect(page.getByText(/does not yet consume remote/)).toHaveCount(0);
  if (isMobile) await expect(page.getByRole("link", {name:"Audit Logs"})).toBeVisible();
  expect(writes).toEqual([]);
});

test("searches players and preserves idempotency on a confirmed SC retry", async ({ page }) => {
  let query: string | null = null;
  const attempts: { key: string; body: unknown }[] = [];
  await page.addInitScript(() => localStorage.setItem("mzg-admin-language", "en"));
  await page.route("http://localhost:8787/api/v1/admin/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (request.method() === "OPTIONS") return route.fulfill({status:204,headers});
    if (request.method() === "POST") {
      attempts.push({key:request.headers()["idempotency-key"],body:request.postDataJSON()});
      return route.fulfill({status:attempts.length === 1 ? 504 : 200,headers,
        json:attempts.length === 1 ? {error:{code:"RR_UPSTREAM_TIMEOUT"}} : {balance:25}});
    }
    if (path === prefix + "/players") query = url.searchParams.get("q");
    const data = path === prefix + "/me/permissions" ? {role:"PLAYER_SUPPORT",permissions:["dashboard.read","players.read","economy.grant"]} :
      path === prefix + "/players" ? {items:query ? [player] : []} :
      path === prefix + "/players/" + id ? player :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} : {items:[],total:0,activity:[]};
    return route.fulfill({status:200,json:data,headers});
  });
  await page.goto("/#apps/reflex-rush/players");
  await page.getByPlaceholder("Username, player ID or friend code").fill(player.public_code);
  await page.getByRole("button", {name:"Search",exact:true}).click();
  await expect(page.getByRole("cell", {name:/^neon/})).toBeVisible();
  expect(query).toBe(player.public_code);
  await page.getByRole("button", {name:"Open",exact:true}).click();
  await page.getByText("Actions",{exact:true}).click();
  await page.getByRole("menuitem",{name:"Grant or correct SC"}).click();
  await page.getByLabel("Type", {exact:true}).selectOption("GRANT");
  await page.getByLabel("Amount", {exact:true}).fill("25");
  await page.getByLabel("Audit reason", {exact:true}).fill("Support ticket 100");
  await page.getByRole("button", {name:"Review change",exact:true}).click();
  expect(attempts).toHaveLength(0);
  async function confirm() {
    await page.getByRole("button", {name:"Confirm change",exact:true}).click();
    await page.getByRole("alertdialog").getByRole("button", {name:"Confirm change",exact:true}).click();
  }
  await confirm();
  await expect(page.getByRole("alert")).toContainText("RR_UPSTREAM_TIMEOUT");
  await confirm();
  await expect(page.getByRole("status").filter({hasText:"Change saved"})).toBeVisible();
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toEqual(attempts[0]);
  expect(attempts[0].key).toMatch(/^[a-f0-9-]{36}$/);
  expect(attempts[0].body).toEqual({kind:"GRANT",amount:25,reason:"Support ticket 100"});
});
