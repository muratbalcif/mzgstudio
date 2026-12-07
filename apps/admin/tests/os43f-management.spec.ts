import { expect, test, type Page } from "@playwright/test";

const prefix = "/api/v1/admin/applications/reflex-rush";
const id = "4c340103-4621-4cf5-88de-ccfbd99e1301";
const headers = {
  "Access-Control-Allow-Origin":"http://localhost:5173","Access-Control-Allow-Credentials":"true",
  "Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers":"Content-Type, X-MZG-Request, Idempotency-Key",
};

async function studio(page:Page, role:string, permissions:string[], respond:(path:string,method:string,body:unknown,key:string)=>unknown) {
  await page.addInitScript(()=>localStorage.setItem("mzg-admin-language","en"));
  await page.route("http://localhost:8787/api/v1/admin/**",async route=>{
    const req=route.request(), path=new URL(req.url()).pathname;
    if (req.method()==="OPTIONS") return route.fulfill({status:204,headers});
    const json = path === prefix+"/me/permissions" ? {role,permissions} :
      path.endsWith("/me") ? {id:"owner",email:"owner@example.test",role:"OWNER"} :
      path.startsWith(prefix) ? respond(path.slice(prefix.length),req.method(),req.postDataJSON(),req.headers()["idempotency-key"]) :
      {items:[],total:0,activity:[]};
    return route.fulfill({status:200,headers,json:json ?? {}});
  });
}

async function submit(page:Page, title:string) {
  const command = page.locator(".rr-command").filter({has:page.getByText(title,{exact:true})});
  await command.locator("summary").click();
  await command.getByRole("textbox",{name:"Audit reason"}).fill("Fixture check");
  await command.getByRole("button",{name:"Review change",exact:true}).click();
  await command.getByRole("button",{name:"Confirm change",exact:true}).click();
  await page.getByRole("alertdialog").getByRole("button",{name:"Confirm change",exact:true}).click();
}

test("challenge schedule shows Istanbul time, waits for confirmation and locks the draft",async({page})=>{
  let status="DRAFT";
  const writes:unknown[]=[];
  const challenge = {id,kind:"DAILY",title:"Fixture event",startsAt:"2099-01-05T07:00:00Z",endsAt:"2099-01-06T07:00:00Z",
    version:1,rules:{template:"REACTION_TRIAL",min_client_version:"2.0.0"}};
  await studio(page,"GAME_ADMIN",["challenges.read","challenges.write"],(path,method,body,key)=>{
    if(path==="/challenges/templates") return {items:{REACTION_TRIAL:{rounds:3,duration_ms:2000,games:["tap_target"],min_correct:2}}};
    if(path==="/challenges/managed") return {items:[{...challenge,status}]};
    if(path.endsWith("/reward-preview")) return {sc_per_completion:20,eligible_audience:"unavailable"};
    if(path.endsWith("/status") && method==="POST") {
      writes.push({body,key});status="SCHEDULED";return {...challenge,status};
    }
    if(path.endsWith(id)) return {challenge:{...challenge,status},metrics:{participants:2,completion_rate:0.5}};
    return {};
  });
  await page.goto("/#apps/reflex-rush/challenges");
  await expect(page.getByRole("cell",{name:"2099-01-05 10:00:00"})).toBeVisible();
  await page.getByRole("button",{name:"Open",exact:true}).click();
  await expect(page.getByText("Edit draft",{exact:true})).toBeVisible();
  await expect(page.getByText("Eligible players",{exact:true})).toBeVisible();
  expect(writes).toHaveLength(0);
  await submit(page,"Schedule challenge");
  await expect(page.getByText("The definition is locked after scheduling.")).toBeVisible();
  await expect(page.getByText("Edit draft",{exact:true})).toHaveCount(0);
  expect(writes).toEqual([{body:{reason:"Fixture check",status:"SCHEDULED"},key:expect.stringMatching(/^[a-f0-9-]{36}$/)}]);
});

test("AI metrics are available to viewers without configuration writes",async({page})=>{
  await studio(page,"ANALYTICS_VIEWER",["analytics.read","liveconfig.read"],path=>{
    if(path==="/config/ai") return {current_version:3,items:[{status:"PUBLISHED",version:3}]};
    return {matches:[{kind:"REAL",_count:{_all:8}},{kind:"BOT",botDifficulty:"easy",_count:{_all:2}}],
      ai_fallback_rate:0.2,average_matched_search_ms:3400};
  });
  await page.goto("/#apps/reflex-rush/matchmaking");
  await expect(page.getByText("AI-ranked RP is permanently disabled.")).toBeVisible();
  await expect(page.getByText("20.0%",{exact:true})).toBeVisible();
  await expect(page.getByText("Create policy draft",{exact:true})).toHaveCount(0);
});

test("challenge wizard sends UTC and only the supported fields",async({page})=>{
  const writes:unknown[]=[];
  await studio(page,"GAME_ADMIN",["challenges.read","challenges.write"],(path,method,body)=>{
    if(path==="/challenges/templates") return {items:{REACTION_TRIAL:{rounds:3,duration_ms:2000,games:["tap_target"],min_correct:2}}};
    if(path==="/challenges/managed" && method==="POST") {
      writes.push(body);return {id,kind:"DAILY"};
    }
    if(path==="/challenges/managed") return {items:[]};
    return {challenge:{id,kind:"DAILY",status:"DRAFT"}};
  });
  await page.goto("/#apps/reflex-rush/challenges");
  await page.getByRole("button",{name:"Create challenge",exact:true}).click();
  await page.getByLabel("Choose a template").selectOption("REACTION_TRIAL");
  const draft = page.locator(".rr-command").filter({hasText:"Enter rules and review draft"});
  await draft.locator("summary").click();
  await draft.getByLabel("Title",{exact:true}).fill("İstanbul QA");
  await draft.getByLabel("Starts at (Europe/Istanbul)",{exact:true}).fill("2099-04-04T00:30:00");
  await draft.getByLabel("Ends at (Europe/Istanbul)",{exact:true}).fill("2099-04-04T01:30:00");
  await draft.locator('[name="min_client_version"]').fill("2.0.0");
  await draft.getByLabel("Audit reason").fill("Fixture creation");
  await draft.getByRole("button",{name:"Review change",exact:true}).click();
  expect(writes).toHaveLength(0);
  await draft.getByRole("button",{name:"Confirm change",exact:true}).click();
  await page.getByRole("alertdialog").getByRole("button",{name:"Confirm change",exact:true}).click();
  await expect.poll(()=>writes.length).toBe(1);
  expect(writes[0]).toEqual({reason:"Fixture creation",definition:{title:"İstanbul QA",kind:"DAILY",
    starts_at:"2099-04-03T21:30:00.000Z",ends_at:"2099-04-03T22:30:00.000Z",
    rules:{difficulty:"STANDARD",rounds:3,duration_ms:2000,min_correct:2,min_client_version:"2.0.0",
      template:"REACTION_TRIAL",games:["tap_target"],cosmetics:[]}}});
});
