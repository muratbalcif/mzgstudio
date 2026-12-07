import { createRequire } from "node:module";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { forwardReflexRush } from "../src/reflex-rush/gateway";

const backendRoot = process.env.OS43B_BACKEND_ROOT;
const database = process.env.OS43B_TEST_DATABASE_URL;
const redis = process.env.OS43B_TEST_REDIS_URL;

it.skipIf(!backendRoot || !database || !redis)("forwards into the real OS-43A guard, player, season and competition LiveOps services", async () => {
  const dbUrl = new URL(database);
  const redisUrl = new URL(redis);
  if (dbUrl.hostname !== "127.0.0.1" || !dbUrl.pathname.endsWith("_test") || redisUrl.hostname !== "127.0.0.1") {
    throw new Error("Use disposable loopback PostgreSQL and Redis instances");
  }
  const old = {...process.env};
  const secret = randomBytes(32).toString("hex");
  const actor = randomUUID();
  const role = "SUPER_ADMIN";
  const keyId = "os43b-integration";
  Object.assign(process.env, {
    NODE_ENV: "test", DATABASE_URL: database, REDIS_URL: redis, LOG_LEVEL: "error",
    FEATURE_ONLINE_AUTH: "true", FEATURE_ADMIN_API: "true", FEATURE_SEASONS: "true", FEATURE_RANKED_PLAY: "true",
    FEATURE_MANAGED_CHALLENGES: "true", FEATURE_SOFT_CURRENCY: "true", RATE_LIMIT_ENABLED: "false", FIREBASE_PROJECT_ID: "os43b-fixture",
    COMPETITIVE_TICKET_SIGNING_KEY: randomBytes(32).toString("hex"), ADMIN_API_KEYS: `${keyId}:${secret}:${role}`,
  });
  const require = createRequire(join(backendRoot, "package.json"));
  const { createApi } = require("./dist/main.js");
  const { PrismaClient } = require("@prisma/client");
  const db = new PrismaClient({datasourceUrl: database});
  const app = await createApi();
  try {
    await app.listen(0, "127.0.0.1");
    const listener = await app.getUrl();
    const env = {
      REFLEX_RUSH_ADMIN_ORIGIN: "https://reflex-integration.test",
      REFLEX_RUSH_ADMIN_KEY_ID: keyId, REFLEX_RUSH_ADMIN_SECRET: secret,
      REFLEX_RUSH_ADMIN_ROLE_BINDINGS: JSON.stringify({[actor]:role}),
    };
    let signed;
    const upstream = (url, init) => {
      // Only the transport changes. The signed request-target reaches Express intact.
      signed = [listener + url.pathname + url.search, init];
      return fetch(...signed);
    };
    async function call(method, target, body, idempotencyKey = randomUUID()) {
      const path = new URL(target, "https://fixture.invalid").pathname;
      const request = new Request("https://studio.integration.test" + target, {
        method, ...(method !== "GET" && {
          headers: {"Content-Type":"application/json", "Idempotency-Key":idempotencyKey},
          body: JSON.stringify(body ?? {}),
        }),
      });
      const res = await forwardReflexRush(request, env, actor, path, upstream);
      return {status:res.status, data:await res.json(), headers:res.headers};
    }

    const initial = await db.competitiveSeason.upsert({
      where: {code:"season_01"}, update: {},
      create: {
        id:randomUUID(), seasonNumber:1, code:"season_01", nameKey:"OS24_SEASON_TITLE_01",
        titleKey:"OS24_SEASON_TITLE_01", descriptionKey:"OS24_SEASON_DESC_01",
        status:"DRAFT", startsAt:new Date("2027-01-01T00:00:00Z"), endsAt:new Date("2027-02-01T00:00:00Z"),
      },
    });
    for (let visit = 0; visit < 2; visit++) {
      const list = await call("GET", "/seasons");
      expect(list.status).toBe(200);
      expect(list.data.items.find(row => row.code === "season_01")?.id).toBe(initial.id);
    }
    expect(await db.competitiveSeason.count({where:{code:"season_01"}})).toBe(1);
    const health = await call("GET", "/health");
    expect(health.status).toBe(200);
    const previous = await fetch(...signed);
    expect(previous.status).toBe(401);
    expect((await previous.json()).error.code).toBe("ADMIN_REPLAY");

    const player = await db.player.create({data:{publicCode:"OS-QW2345"}});
    expect((await call("GET", "/players?q=OS%2dQW2345&limit=10")).data.items[0].id).toBe(player.id);
    expect((await call("GET", `/players/${player.id}`)).status).toBe(200);
    const idem = randomUUID();
    const adjustment = {kind:"GRANT", amount:25, reason:"Integration fixture"};
    const target = `/players/${player.id}/wallet-adjustments`;
    expect((await call("POST", target, adjustment, idem)).data.balance).toBe(25);
    const repeat = await call("POST", target, adjustment, idem);
    expect(repeat.headers.get("Idempotent-Replay")).toBe("true");
    expect((await call("POST", target, {...adjustment, amount:50}, idem)).data.error.code).toBe("IDEMPOTENCY_KEY_REUSED");
    const wallet = await call("GET", `/players/${player.id}/wallet`);
    expect(wallet.data.ledger).toHaveLength(1);

    const starts_at = new Date(Date.now() + 3_600_000).toISOString();
    const ends_at = new Date(Date.now() + 86_400_000).toISOString();
    const draft = await call("POST", "/seasons", {starts_at, ends_at, code:"OS43B_E2E"});
    expect(draft.status).toBe(200);
    const season = `/seasons/${draft.data.id}`;
    expect((await call("PATCH", season, {names:{en:{title:"Integration draft"}}})).status).toBe(200);
    expect((await call("GET", season + "/reward-preview")).status).toBe(200);
    expect((await call("POST", season + "/schedule")).status).toBe(200);
    expect((await call("POST", season + "/start", {confirm:"wrong", reason:"fixture test"})).data.error.code).toBe("CONFIRMATION_REQUIRED");
    expect((await call("POST", season + "/start", {confirm:"OS43B_E2E", reason:"fixture test"})).status).toBe(200);
    expect((await call("POST", season + "/finalize", {confirm:"OS43B_E2E", reason:"fixture test"})).status).toBe(200);
    expect((await call("POST", season + "/retry-finalization")).data.error.code).toBe("SEASON_NOT_FINALIZING");
    expect((await call("POST", season + "/retry-rewards")).status).toBe(200);
    expect((await call("POST", season + "/archive")).status).toBe(200);
    expect((await call("GET", season)).data.season.status).toBe("ARCHIVED");

    const duplicate = await call("POST", season + "/duplicate", {starts_at: new Date(Date.now() + 172_800_000).toISOString()});
    expect(duplicate.status).toBe(200);
    expect((await call("POST", `/seasons/${duplicate.data.id}/cancel`, {reason:"fixture test"})).status).toBe(200);

    await db.competitiveSeason.update({where:{id: draft.data.id}, data:{status:"FINALIZING"}});
    await db.seasonFinalizationJob.update({where:{seasonId: draft.data.id}, data:{status:"FAILED"}});
    expect((await call("POST", season + "/retry-finalization")).status).toBe(200);
    expect((await call("GET", season)).data.season.status).toBe("COMPLETED");

    const reason = "Isolated Studio LiveOps verification";
    expect((await call("GET", "/matchmaking/metrics?days=7")).data.ranked_ai_rp).toBe(false);
    const first = await call("POST","/config/ai/drafts",{payload:{rounds:4},reason});
    expect(first.status).toBe(200);
    const publish = version=>call("POST",`/config/ai/${version}/publish`,{reason});
    expect((await call("GET",`/config/ai/${first.data.version}/preview`)).data.valid).toBe(true);
    expect((await publish(first.data.version)).status).toBe(200);
    const second = await call("POST","/config/ai/drafts",{payload:{rounds:6},reason});
    expect((await publish(second.data.version)).status).toBe(200);
    const rollback = await call("POST","/config/ai/rollback",{to_version:first.data.version,reason});
    expect(rollback.status).toBe(200);
    expect(rollback.data.published.payload.rounds).toBe(4);

    const templates = await call("GET","/challenges/templates");
    expect(templates.data.items).toHaveProperty("REACTION_TRIAL");
    const definition = {kind:"SPECIAL_EVENT",title:"İstanbul fixture",starts_at,ends_at,
      rules:{template:"REACTION_TRIAL",min_client_version:"2.0.0"}};
    const managed = await call("POST","/challenges/managed",{definition,reason});
    expect(managed.status).toBe(200);
    const managedPath = `/challenges/managed/${managed.data.id}`;
    expect((await call("GET",managedPath+"/reward-preview")).status).toBe(200);
    const scheduleKey = randomUUID();
    const schedule = {status:"SCHEDULED",reason};
    expect((await call("POST",managedPath+"/status",schedule,scheduleKey)).data.status).toBe("SCHEDULED");
    expect((await call("POST",managedPath+"/status",schedule,scheduleKey)).headers.get("Idempotent-Replay")).toBe("true");
    expect((await call("PATCH",managedPath,{definition,reason})).data.error.code).toBe("CHALLENGE_FROZEN");
    expect((await call("POST",managedPath+"/status",{status:"CANCELLED",reason})).data.status).toBe("CANCELLED");
    const audit = await db.adminAuditLog.findMany({where:{targetId:managed.data.id},select:{action:true,reason:true}});
    expect(audit.map(row=>row.action).sort()).toEqual(["CHALLENGE_CANCELLED","CHALLENGE_CREATED","CHALLENGE_SCHEDULED"]);
    expect(audit.every(row=>row.reason===reason)).toBe(true);
    const when = new Date(Date.now()-86_400_000);
    await db.analyticsEvent.create({data:{playerId:player.id,id:randomUUID(),version:1,type:"minigame_outcome",
      occurredAt:when,platform:"ios",locale:"tr",appVersion:"3.0.0",mode:"classic",game:"tap_target",
      difficulty:2,outcome:"success",reactionMs:150}});
    const insights = await call("GET","/analytics/minigames?platform=ios&locale=tr&difficulty=2");
    expect(insights.status).toBe(200);
    expect(insights.data.items).toMatchObject([{game:"tap_target",plays:1,success_rate:1,p50:150}]);
    expect((await call("GET","/analytics/overview?platform=ios")).data.server_verified.economy.status).toBe("unavailable");

    const targetPlayer = await db.player.create({data:{publicCode:"OS-QW2346"}});
    const run = await db.competitiveRun.create({data:{playerId:targetPlayer.id,partition:"ranked-fixture",config:{},
      seed:"private-fixture-seed",expiresAt:new Date(Date.now()+3600000),status:"REVIEW_REQUIRED"}});
    const reportRow = await db.playerReport.create({data:{reporterId:player.id,targetId:targetPlayer.id,category:"SUSPECTED_CHEATING"}});
    const reportRoute = `/moderation/reports/${reportRow.id}`;
    expect((await call("PATCH",reportRoute,{reason,priority:"HIGH",status:"IN_REVIEW",
      evidence:[{type:"RUN",id:run.id}]})).status).toBe(200);
    expect((await call("GET",reportRoute+`/evidence/RUN/${run.id}`)).data.evidence).not.toHaveProperty("seed");
    expect((await call("GET",reportRoute+`/evidence/UNKNOWN/${run.id}`)).data.error.code).toBe("RR_ROUTE_NOT_ALLOWED");
    const close = {status:"DISMISSED",resolution:"INSUFFICIENT_EVIDENCE",reason};
    expect((await call("PATCH",reportRoute,close)).data.error.code).toBe("CONFIRMATION_REQUIRED");
    expect((await call("PATCH",reportRoute,{...close,confirm:reportRow.id})).status).toBe(200);
    await db.competitiveRiskSignal.create({data:{runId:run.id,code:"ABNORMAL_REACTION",evidence:{rounds:10}}});
    const signalRoute = `/integrity/signals/${run.id}/review`;
    const review = {decision:"CLEAR",code:"ABNORMAL_REACTION",reason};
    const reviewKey = randomUUID();
    expect((await call("POST",signalRoute,review,reviewKey)).data.status).toBe("CLEARED");
    expect((await call("POST",signalRoute,review,reviewKey)).headers.get("Idempotent-Replay")).toBe("true");
    expect(await db.adminAuditLog.count({where:{targetId:run.id,action:"INTEGRITY_SIGNAL_CLEARED",reason}})).toBe(1);
    expect((await call("GET",reportRoute)).data.history).toHaveLength(2);

    env.REFLEX_RUSH_ADMIN_ROLE_BINDINGS = JSON.stringify({[actor]:"MARKETING_MANAGER"});
    expect((await call("POST","/config/ai/drafts",{payload:{rounds:7},reason})).data.error.code).toBe("RR_PERMISSION_DENIED");

    env.REFLEX_RUSH_ADMIN_ROLE_BINDINGS = JSON.stringify({[actor]:"ANALYTICS_VIEWER"});
    expect((await call("POST", target, adjustment)).data.error.code).toBe("RR_PERMISSION_DENIED");
    expect((await call("GET","/integrity/signals")).data.error.code).toBe("RR_PERMISSION_DENIED");
  } finally {
    await app.close();
    await db.$disconnect();
    for (const key of Object.keys(process.env)) if (!Object.hasOwn(old, key)) delete process.env[key];
    Object.assign(process.env, old);
  }
}, 60_000);
