import { id, now, type Env } from "../env";
import { decryptToken } from "./crypto";
import { ProductRegistry } from "./product-registry";
import { GooglePlayVerificationProvider } from "./providers/google-play";
import { AppleVerificationProvider } from "./providers/apple";
import { PurchaseRepository, type TransactionRow } from "./repository";
import type { Platform, StoreVerificationProvider } from "./types";

type OutboxRow = {
  id: string;
  transaction_id: string;
  kind: "GRANT" | "ACKNOWLEDGE" | "CONSUME" | "RECONCILE";
  payload: string;
  status: string;
  attempts: number;
};

/**
 * Durable outbox worker: grants to Reflex Rush (or other app backends), then
 * acknowledges / consumes on Google Play only after a successful grant.
 */
export class PurchaseGrantDispatcher {
  private readonly repo: PurchaseRepository;
  private readonly registry: ProductRegistry;
  private readonly providers: Record<Platform, StoreVerificationProvider>;

  constructor(
    private readonly env: Env,
    private readonly fetchImpl: typeof fetch = fetch,
    providers?: Partial<Record<Platform, StoreVerificationProvider>>,
  ) {
    this.repo = new PurchaseRepository(env.DB);
    this.registry = new ProductRegistry(env.DB);
    this.providers = {
      android: providers?.android ?? new GooglePlayVerificationProvider(env, fetchImpl),
      ios: providers?.ios ?? new AppleVerificationProvider(),
    };
  }

  async processReady(limit = 25): Promise<{ processed: number; succeeded: number; failed: number }> {
    const { results } = await this.repo.readyOutbox(limit);
    let succeeded = 0;
    let failed = 0;
    for (const row of (results ?? []) as OutboxRow[]) {
      const ok = await this.processOne(row);
      if (ok) succeeded += 1;
      else failed += 1;
    }
    return { processed: (results ?? []).length, succeeded, failed };
  }

  /** Queue a server-to-server revoke against the app backend after refund confirmation. */
  async enqueueRevoke(transactionId: string, reason: string): Promise<void> {
    await this.repo.enqueueOutbox(transactionId, "RECONCILE", {
      action: "REVOKE",
      reason,
      idempotencyKey: `revoke:${transactionId}`,
    });
  }

  async retryTransaction(transactionId: string): Promise<boolean> {
    const tx = await this.repo.byId(transactionId);
    if (!tx) return false;
    if (tx.grant_status === "GRANTED" && ["ACKNOWLEDGED", "CONSUMED"].includes(tx.acknowledgement_status)) {
      return true;
    }
    if (tx.verification_status !== "VERIFIED") return false;
    await this.env.DB.prepare(
      "UPDATE purchase_outbox SET status='PENDING', available_at=?, updated_at=?, last_error=NULL WHERE transaction_id=? AND status IN ('FAILED','PENDING')",
    ).bind(now(), now(), transactionId).run();
    if (tx.grant_status === "FAILED" || tx.grant_status === "RETRYING") {
      await this.repo.updateStatus(transactionId, { grant_status: "RETRYING", last_error: null });
    }
    return true;
  }

  private async processOne(row: OutboxRow): Promise<boolean> {
    await this.env.DB.prepare(
      "UPDATE purchase_outbox SET status='PROCESSING', attempts=attempts+1, updated_at=? WHERE id=?",
    ).bind(now(), row.id).run();

    try {
      const payload = JSON.parse(row.payload) as Record<string, unknown>;
      if (row.kind === "GRANT") {
        await this.deliverGrant(row.transaction_id, payload);
      } else if (row.kind === "ACKNOWLEDGE" || row.kind === "CONSUME") {
        await this.storeFollowUp(row.transaction_id, row.kind);
      } else if (row.kind === "RECONCILE" && payload.action === "REVOKE") {
        await this.deliverRevoke(row.transaction_id, String(payload.reason ?? "REFUND"), String(payload.idempotencyKey ?? `revoke:${row.transaction_id}`));
      } else {
        await this.markOutbox(row.id, "SUCCEEDED");
        return true;
      }
      await this.markOutbox(row.id, "SUCCEEDED");
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 240) : "outbox_failed";
      const attempts = row.attempts + 1;
      const delay = Math.min(3600, 15 * 2 ** Math.min(attempts, 8));
      await this.env.DB.prepare(
        "UPDATE purchase_outbox SET status='FAILED', available_at=?, last_error=?, updated_at=? WHERE id=?",
      ).bind(new Date(Date.now() + delay * 1000).toISOString(), message, now(), row.id).run();
      await this.repo.updateStatus(row.transaction_id, {
        grant_status: row.kind === "GRANT" ? "RETRYING" : undefined,
        acknowledgement_status: row.kind === "GRANT" ? undefined : "FAILED",
        last_error: message,
      });
      return false;
    }
  }

  private async deliverGrant(transactionId: string, payload: Record<string, unknown>) {
    const tx = await this.repo.byId(transactionId);
    if (!tx) throw new Error("transaction_missing");
    if (tx.grant_status === "GRANTED") {
      await this.enqueueStoreFollowUp(tx);
      return;
    }

    const application = await this.registry.applicationById(tx.application_id);
    if (!application?.grant_base_url) throw new Error("grant_base_url_missing");
    if (!this.env.PURCHASE_GRANT_SECRET) throw new Error("grant_secret_missing");

    const idempotencyKey = String(payload.idempotencyKey ?? `grant:${transactionId}`);
    const body = {
      transactionId,
      applicationId: tx.application_id,
      playerId: tx.player_id,
      productId: tx.product_id,
      productType: payload.productType,
      entitlementIds: payload.entitlementIds ?? [],
      coinAmount: Number(payload.coinAmount ?? 0),
      quantity: tx.quantity,
      platform: tx.platform,
      externalTransactionId: tx.external_transaction_id,
      idempotencyKey,
    };

    const grantId = id();
    const time = now();
    await this.env.DB.prepare(
      `INSERT INTO purchase_grants(id, transaction_id, application_id, player_id, idempotency_key, grant_type, payload, status, attempts, last_error, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,'PENDING',1,NULL,?,?)
       ON CONFLICT(idempotency_key) DO UPDATE SET attempts=attempts+1, updated_at=excluded.updated_at`,
    ).bind(
      grantId,
      transactionId,
      tx.application_id,
      tx.player_id,
      idempotencyKey,
      Number(payload.coinAmount ?? 0) > 0 ? "CURRENCY" : "ENTITLEMENT",
      JSON.stringify(body),
      time,
      time,
    ).run();

    const signature = await signGrant(JSON.stringify(body), this.env.PURCHASE_GRANT_SECRET);
    const response = await this.fetchImpl(new URL("/internal/v1/purchases/grant", application.grant_base_url).toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-MZG-Grant-Signature": signature,
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const detail = `grant_http_${response.status}`;
      await this.env.DB.prepare(
        "UPDATE purchase_grants SET status='FAILED', last_error=?, updated_at=? WHERE idempotency_key=?",
      ).bind(detail, now(), idempotencyKey).run();
      throw new Error(detail);
    }

    await this.env.DB.prepare(
      "UPDATE purchase_grants SET status='SUCCEEDED', updated_at=? WHERE idempotency_key=?",
    ).bind(now(), idempotencyKey).run();
    await this.repo.updateStatus(transactionId, {
      grant_status: "GRANTED",
      granted_at: now(),
      last_error: null,
    });
    await this.repo.recordEvent({
      applicationId: tx.application_id,
      transactionId,
      eventType: "GRANT_OK",
      dedupeKey: `grant-ok:${transactionId}`,
      payload: { productId: tx.product_id },
    });
    await this.enqueueStoreFollowUp(tx);
  }

  private async deliverRevoke(transactionId: string, reason: string, idempotencyKey: string) {
    const tx = await this.repo.byId(transactionId);
    if (!tx) throw new Error("transaction_missing");
    const application = await this.registry.applicationById(tx.application_id);
    if (!application?.grant_base_url) throw new Error("grant_base_url_missing");
    if (!this.env.PURCHASE_GRANT_SECRET) throw new Error("grant_secret_missing");
    const body = {
      transactionId,
      applicationId: tx.application_id,
      playerId: tx.player_id,
      productId: tx.product_id,
      platform: tx.platform,
      idempotencyKey,
      reason,
    };
    const signature = await signGrant(JSON.stringify(body), this.env.PURCHASE_GRANT_SECRET);
    const response = await this.fetchImpl(new URL("/internal/v1/purchases/revoke", application.grant_base_url).toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-MZG-Grant-Signature": signature,
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`revoke_http_${response.status}`);
    await this.repo.recordEvent({
      applicationId: tx.application_id,
      transactionId,
      eventType: "REVOKE_OK",
      dedupeKey: `revoke-ok:${transactionId}`,
      payload: { reason },
    });
  }

  private async enqueueStoreFollowUp(tx: TransactionRow) {
    const product = await this.registry.product(tx.application_id, tx.product_id, tx.platform);
    if (!product) return;
    if (tx.acknowledgement_status === "ACKNOWLEDGED" || tx.acknowledgement_status === "CONSUMED") return;
    const kind = product.product_type === "CONSUMABLE" ? "CONSUME" : "ACKNOWLEDGE";
    await this.repo.enqueueOutbox(tx.id, kind, { transactionId: tx.id });
  }

  private async storeFollowUp(transactionId: string, kind: "ACKNOWLEDGE" | "CONSUME") {
    const tx = await this.repo.byId(transactionId);
    if (!tx) throw new Error("transaction_missing");
    if (!tx.purchase_token_encrypted || !this.env.PURCHASE_TOKEN_SECRET) throw new Error("token_unavailable");
    const application = await this.registry.applicationById(tx.application_id);
    const product = await this.registry.product(tx.application_id, tx.product_id, tx.platform);
    if (!application || !product) throw new Error("product_missing");
    const packageName = tx.platform === "android" ? application.android_package_name : application.ios_bundle_id;
    if (!packageName) throw new Error("package_missing");

    // Never consume/ack before grant.
    if (tx.grant_status !== "GRANTED") throw new Error("grant_incomplete");

    const token = await decryptToken(tx.purchase_token_encrypted, this.env.PURCHASE_TOKEN_SECRET);
    const provider = this.providers[tx.platform];
    const result = kind === "CONSUME"
      ? await provider.consume({ packageName, productId: product.product_id, purchaseToken: token })
      : await provider.acknowledge({
        packageName,
        productId: product.product_id,
        productType: product.product_type,
        purchaseToken: token,
      });
    if (!result.ok) throw new Error(result.code ?? "store_followup_failed");

    await this.repo.updateStatus(transactionId, {
      acknowledgement_status: kind === "CONSUME" ? "CONSUMED" : "ACKNOWLEDGED",
      acknowledged_at: now(),
      last_error: null,
    });
    await this.repo.recordEvent({
      applicationId: tx.application_id,
      transactionId,
      eventType: kind === "CONSUME" ? "CONSUMED" : "ACKNOWLEDGED",
      dedupeKey: `${kind.toLowerCase()}:${transactionId}`,
      payload: {},
    });
  }

  private markOutbox(outboxId: string, status: "SUCCEEDED" | "FAILED") {
    return this.env.DB.prepare(
      "UPDATE purchase_outbox SET status=?, updated_at=? WHERE id=?",
    ).bind(status, now(), outboxId).run();
  }
}

async function signGrant(body: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
