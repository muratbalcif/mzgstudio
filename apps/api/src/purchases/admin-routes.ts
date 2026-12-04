import { Hono } from "hono";
import { z } from "zod";
import { canOperate } from "@mzg/shared";
import { audit, type Api } from "../repository";
import { now } from "../env";
import { PurchaseGrantDispatcher } from "./grant-dispatcher";
import { ProductRegistry } from "./product-registry";
import { PurchaseRepository } from "./repository";

export const purchaseAdminRoutes = new Hono<Api>();

purchaseAdminRoutes.get("/applications", async (c) => {
  const registry = new ProductRegistry(c.env.DB);
  return c.json({ items: await registry.listApplications() });
});

purchaseAdminRoutes.get("/products", async (c) => {
  const registry = new ProductRegistry(c.env.DB);
  const applicationId = c.req.query("applicationId") || undefined;
  return c.json({ items: await registry.listProducts(applicationId) });
});

purchaseAdminRoutes.get("/transactions", async (c) => {
  const repo = new PurchaseRepository(c.env.DB);
  const page = Math.max(1, Number(c.req.query("page") ?? 1));
  const limit = 30;
  const result = await repo.listTransactions({
    applicationId: c.req.query("applicationId") || undefined,
    verificationStatus: c.req.query("verificationStatus") || undefined,
    grantStatus: c.req.query("grantStatus") || undefined,
    q: c.req.query("q") || undefined,
    limit,
    offset: (page - 1) * limit,
  });
  return c.json({ total: result.total, items: result.items, page });
});

purchaseAdminRoutes.get("/transactions/:id", async (c) => {
  const repo = new PurchaseRepository(c.env.DB);
  const row = await repo.byId(c.req.param("id"));
  if (!row) return c.json({ error: "NOT_FOUND" }, 404);
  const { purchase_token_encrypted: _token, purchase_token_hash: _hash, ...safe } = row;
  const events = await c.env.DB.prepare(
    "SELECT id, event_type, created_at, payload FROM purchase_events WHERE transaction_id=? ORDER BY created_at DESC LIMIT 50",
  ).bind(row.id).all();
  const grants = await c.env.DB.prepare(
    "SELECT id, idempotency_key, grant_type, status, attempts, last_error, created_at, updated_at FROM purchase_grants WHERE transaction_id=? ORDER BY created_at DESC",
  ).bind(row.id).all();
  return c.json({ ...safe, events: events.results ?? [], grants: grants.results ?? [] });
});

purchaseAdminRoutes.get("/pending", async (c) => {
  const repo = new PurchaseRepository(c.env.DB);
  const pending = await repo.listTransactions({
    applicationId: c.req.query("applicationId") || undefined,
    verificationStatus: "PENDING",
    limit: 50,
    offset: 0,
  });
  const grants = await repo.listTransactions({
    applicationId: c.req.query("applicationId") || undefined,
    grantStatus: "RETRYING",
    limit: 50,
    offset: 0,
  });
  const failed = await repo.listTransactions({
    applicationId: c.req.query("applicationId") || undefined,
    grantStatus: "FAILED",
    limit: 50,
    offset: 0,
  });
  return c.json({
    pendingVerification: pending.items,
    retryingGrants: grants.items,
    failedGrants: failed.items,
  });
});

purchaseAdminRoutes.get("/refunded", async (c) => {
  const repo = new PurchaseRepository(c.env.DB);
  const result = await repo.listTransactions({
    applicationId: c.req.query("applicationId") || undefined,
    verificationStatus: "REFUNDED",
    limit: 50,
    offset: 0,
  });
  return c.json(result);
});

const retryBody = z.object({
  transactionId: z.string().uuid().or(z.string().min(8).max(64)),
});

purchaseAdminRoutes.post("/grants/retry", async (c) => {
  if (!canOperate(c.get("actor").role)) return c.json({ error: "FORBIDDEN" }, 403);
  const body = retryBody.parse(await c.req.json());
  const dispatcher = new PurchaseGrantDispatcher(c.env);
  const ok = await dispatcher.retryTransaction(body.transactionId);
  if (!ok) return c.json({ error: "RETRY_NOT_ALLOWED" }, 409);
  await audit(c.env.DB, c.get("actor"), "RETRY_GRANT", "purchases", body.transactionId).run();
  await dispatcher.processReady(10);
  return c.json({ ok: true, transactionId: body.transactionId, at: now() });
});
