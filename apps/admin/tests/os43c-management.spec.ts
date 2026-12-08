import { expect, test, type Page } from "@playwright/test";

const id = "4c340103-4621-4cf5-88de-ccfbd99e1301";
const prefix = "/api/v1/admin/applications/reflex-rush";
const headers = {
  "Access-Control-Allow-Origin": "http://localhost:5173", "Access-Control-Allow-Credentials": "true",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, X-MZG-Request, Idempotency-Key",
};
const player = {
  id, username: "neon", display_name: "Neon", public_code: "OS-QW2345", account: "username", status: "active",
  created_at: "2026-11-01T09:00:00.000Z", last_active_at: "2026-12-06T21:30:00.000Z",
  level: 7, total_xp: 1840, sc_balance: 320, rating_points: 1210, league: "gold",
};
const season = { id, code: "season_01", season_number: 1, status: "ACTIVE", starts_at: "2026-12-01T00:00:00.000Z", ends_at: "2099-01-10T00:00:00.000Z" };

async function mock(page: Page, permissions: string[], reads: URL[], writes: { path: string; body: unknown }[]) {
  await page.addInitScript(() => localStorage.setItem("mzg-admin-language", "en"));
  await page.route("http://localhost:8787/api/v1/admin/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (request.method() === "OPTIONS") return route.fulfill({status:204,headers});
    if (request.method() !== "GET") {
      writes.push({path, body:request.postDataJSON()});
      return route.fulfill({status:200,headers,json:{id:"5d340103-4621-4cf5-88de-ccfbd99e1302"}});
    }
    reads.push(url);
    const data = path === prefix + "/me/permissions" ? {role:"GAME_ADMIN",permissions} :
      path === prefix + "/players" ? {items:[player],next_cursor:null} :
      path === prefix + "/players/" + id ? player :
      path === prefix + "/players/" + id + "/social" ? {friends:3,friend_requests:[],duels:[{id:"duel-1",status:"COMPLETED"}],blocks_issued:0,blocks_received:0} :
      path === prefix + "/bots/list" ? {items:[{id:"bot-1",username:"Rival",status:"ACTIVE"}]} :
      path === prefix + "/seasons" ? {items:[season]} :
      path === prefix + "/seasons/" + id ? {season, participants:42, finalization:null, rewards:{}} :
      path === prefix + "/seasons/" + id + "/reward-preview" ? {tiers:[{league:"gold",eligible_players:12,ineligible_players:3,sc_each:300,sc_total:3600}]} :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} : {items:[],total:0,activity:[]};
    return route.fulfill({status:200,json:data,headers});
  });
}

test("player directory filters and sorts server-side and shows progression columns", async ({ page }) => {
  const reads: URL[] = [];
  const writes: { path: string; body: unknown }[] = [];
  await mock(page, ["dashboard.read","players.read","bots.read"], reads, writes);
  await page.goto("/#apps/reflex-rush/players");
  await expect(page.getByRole("cell", {name:/^neon/})).toBeVisible();
  for (const column of ["Level","XP","SC","RP","Last activity","Account type"]) {
    await expect(page.getByRole("columnheader", {name:column,exact:true})).toBeVisible();
  }
  await page.getByText("Filters",{exact:true}).click();
  await page.locator("select[name=account]").selectOption("guest");
  await page.locator("select[name=sort]").selectOption("created_asc");
  await page.getByRole("button", {name:"Search",exact:true}).click();
  await expect.poll(() => reads.some(url => url.pathname === prefix + "/players" &&
    url.searchParams.get("account") === "guest" && url.searchParams.get("sort") === "created_asc")).toBe(true);
  await page.getByRole("button", {name:"Open",exact:true}).click();
  for (const tab of ["Overview","Gameplay","Economy","Social","Activity","Management"]) await expect(page.getByRole("button", {name:tab,exact:true})).toBeVisible();
  await page.getByRole("button", {name:"Social",exact:true}).click();
  await page.getByRole("button", {name:"Duels",exact:true}).click();
  await expect(page.getByRole("cell", {name:"duel-1"})).toBeVisible();
  await page.getByRole("button", {name:"Back",exact:true}).click();
  await page.getByRole("button", {name:"Bots",exact:true}).click();
  await expect(page.getByText(/Bots are synthetic accounts/)).toBeVisible();
  await expect(page.getByRole("cell", {name:"Rival"})).toBeVisible();
  expect(writes).toEqual([]);
});

test("season_01 loads with countdown and distribution; wizard sends Istanbul time as UTC", async ({ page }) => {
  const reads: URL[] = [];
  const writes: { path: string; body: unknown }[] = [];
  await mock(page, ["dashboard.read","seasons.read","seasons.write"], reads, writes);
  await page.goto("/#apps/reflex-rush/seasons");
  await expect(page.locator(".rr-season-ends")).toContainText(/Ends in\s*\d+d/);
  await expect(page.locator(".rr-summary").getByText("42",{exact:true})).toBeVisible();
  await expect(page.getByRole("cell", {name:/^3[,.]600$/})).toBeVisible();
  expect(writes).toEqual([]);

  await page.getByRole("button", {name:"+ Create season"}).click();
  const form = page.getByRole("dialog").locator("form.rr-form");
  await expect(form.getByRole("button", {name:"Review change",exact:true})).toBeHidden();
  await form.locator("[name=season_number]").fill("2");
  await form.locator("[name=code]").fill("SEASON_02");
  await form.locator("[name=name_en]").fill("Season 2");
  await form.locator("[name=name_tr]").fill("Sezon 2");
  await form.getByRole("button", {name:"Next",exact:true}).click();
  await form.locator("[name=starts_at]").fill("2099-01-10T03:00:00");
  await form.locator("[name=ends_at]").fill("2099-02-10T03:00:00");
  await form.getByRole("button", {name:"Next",exact:true}).click();
  await form.getByRole("button", {name:"Review change",exact:true}).click();
  await page.getByRole("button", {name:"Confirm change",exact:true}).click();
  await page.getByRole("alertdialog").getByRole("button", {name:"Confirm change",exact:true}).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].path).toBe(prefix + "/seasons");
  expect(writes[0].body).toMatchObject({
    season_number: 2, code: "SEASON_02",
    starts_at: "2099-01-10T00:00:00.000Z", ends_at: "2099-02-10T00:00:00.000Z",
    names: {en: {title: "Season 2"}, tr: {title: "Sezon 2"}},
  });
});
