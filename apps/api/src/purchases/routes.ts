import { Hono } from "hono";
import { z } from "zod";
import type { Api } from "../repository";
import { limit } from "../security";
import { authenticatePlayer } from "./player-auth";
import { PurchaseReconciliationService } from "./reconciliation";
import { PurchaseVerificationService } from "./verification-service";

const verifyBody = z.object({
  applicationId: z.string().min(1).max(128),
  platform: z.enum(["android", "ios"]),
  productId: z.string().regex(/^[A-Za-z0-9_.-]{3,128}$/),
  // A StoreKit 2 signed transaction carries three certificates and is about 5 KB; Play tokens are far shorter.
  purchaseToken: z.string().min(8).max(16_384),
});

const restoreBody = z.object({
  applicationId: z.string().min(1).max(128),
});

export const purchaseRoutes = new Hono<Api>();

purchaseRoutes.use("*", async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  // Player routes use Firebase ID tokens — never Cloudflare Access.
  if (c.req.path.includes("/webhooks/google")) {
    await next();
    return;
  }
  const player = await authenticatePlayer(c.env, c.req.header("Authorization"));
  if (!player) return c.json({ error: "UNAUTHORIZED" }, 401);
  if (!await limit(c.env, "purchase", player.uid, 60, 60)) return c.json({ error: "RATE_LIMITED" }, 429);
  c.set("actor", { id: player.uid, email: player.email ?? `${player.uid}@player.local`, role: "VIEWER" });
  await next();
});

purchaseRoutes.post("/verify", async (c) => {
  const body = verifyBody.parse(await c.req.json());
  const playerId = c.get("actor").id;
  const service = new PurchaseVerificationService(c.env);
  const result = await service.verify(playerId, body);
  if (result.status === "REJECTED") {
    return c.json({ error: result.code, message: result.message, transactionId: result.transactionId }, 400);
  }
  return c.json(result, result.status === "PENDING" ? 202 : 200);
});

purchaseRoutes.get("/transactions/:id", async (c) => {
  const service = new PurchaseVerificationService(c.env);
  const row = await service.transactionForPlayer(c.req.param("id"), c.get("actor").id);
  if (!row) return c.json({ error: "NOT_FOUND" }, 404);
  return c.json(row);
});

purchaseRoutes.get("/entitlements", async (c) => {
  const applicationId = c.req.query("applicationId");
  if (!applicationId) return c.json({ error: "VALIDATION", issues: [{ path: ["applicationId"], message: "Required" }] }, 422);
  const service = new PurchaseVerificationService(c.env);
  return c.json(await service.entitlements(c.get("actor").id, applicationId));
});

purchaseRoutes.post("/restore", async (c) => {
  const body = restoreBody.parse(await c.req.json());
  const service = new PurchaseVerificationService(c.env);
  return c.json(await service.restore(c.get("actor").id, body.applicationId));
});

purchaseRoutes.post("/webhooks/google", async (c) => {
  if (!await limit(c.env, "rtdn", c.req.header("CF-Connecting-IP") ?? "rtdn", 120, 60)) {
    return c.json({ error: "RATE_LIMITED" }, 429);
  }
  const raw = await c.req.text();
  const service = new PurchaseReconciliationService(c.env);
  const result = await service.handleGoogleWebhook(raw, c.req.header("Authorization"));
  if (!result.accepted && result.reason === "UNAUTHORIZED") return c.json({ error: "UNAUTHORIZED" }, 401);
  if (!result.accepted) return c.json({ error: result.reason ?? "REJECTED" }, 400);
  return c.json({ ok: true, reason: result.reason }, 200);
});
