import { id, now } from "../env";
import type { AckStatus, GrantStatus, Platform, VerificationStatus } from "./types";

export type TransactionRow = {
  id: string;
  application_id: string;
  platform: Platform;
  product_id: string;
  external_transaction_id: string;
  purchase_token_hash: string;
  purchase_token_encrypted: string | null;
  player_id: string;
  quantity: number;
  verification_status: VerificationStatus;
  grant_status: GrantStatus;
  acknowledgement_status: AckStatus;
  order_id: string | null;
  purchase_state: number | null;
  verified_at: string | null;
  granted_at: string | null;
  acknowledged_at: string | null;
  refunded_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export class PurchaseRepository {
  constructor(private readonly db: D1Database) {}

  byTokenHash(applicationId: string, hash: string) {
    return this.db.prepare(
      "SELECT * FROM purchase_transactions WHERE application_id=? AND purchase_token_hash=?",
    ).bind(applicationId, hash).first<TransactionRow>();
  }

  byExternalId(applicationId: string, platform: string, externalTransactionId: string) {
    return this.db.prepare(
      "SELECT * FROM purchase_transactions WHERE application_id=? AND platform=? AND external_transaction_id=?",
    ).bind(applicationId, platform, externalTransactionId).first<TransactionRow>();
  }

  byId(transactionId: string) {
    return this.db.prepare("SELECT * FROM purchase_transactions WHERE id=?").bind(transactionId).first<TransactionRow>();
  }

  async insertPending(row: {
    applicationId: string;
    platform: Platform;
    productId: string;
    externalTransactionId: string;
    tokenHash: string;
    tokenEncrypted: string;
    playerId: string;
    quantity: number;
    verificationStatus: VerificationStatus;
    grantStatus: GrantStatus;
    acknowledgementStatus: AckStatus;
    orderId?: string;
    purchaseState?: number;
  }): Promise<string> {
    const transactionId = id();
    const time = now();
    await this.db.prepare(
      `INSERT INTO purchase_transactions(
        id, application_id, platform, product_id, external_transaction_id, purchase_token_hash,
        purchase_token_encrypted, player_id, quantity, verification_status, grant_status,
        acknowledgement_status, order_id, purchase_state, verified_at, granted_at, acknowledged_at,
        refunded_at, last_error, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL,NULL,NULL,NULL,?,?)`,
    ).bind(
      transactionId,
      row.applicationId,
      row.platform,
      row.productId,
      row.externalTransactionId,
      row.tokenHash,
      row.tokenEncrypted,
      row.playerId,
      row.quantity,
      row.verificationStatus,
      row.grantStatus,
      row.acknowledgementStatus,
      row.orderId ?? null,
      row.purchaseState ?? null,
      time,
      time,
    ).run();
    return transactionId;
  }

  async updateStatus(transactionId: string, patch: Partial<{
    verification_status: VerificationStatus;
    grant_status: GrantStatus;
    acknowledgement_status: AckStatus;
    verified_at: string | null;
    granted_at: string | null;
    acknowledged_at: string | null;
    refunded_at: string | null;
    last_error: string | null;
    order_id: string | null;
    purchase_state: number | null;
    external_transaction_id: string;
  }>) {
    const entries = Object.entries(patch).filter(([, value]) => value !== undefined);
    if (!entries.length) return;
    const sets = entries.map(([key]) => `${key}=?`).join(",");
    await this.db.prepare(
      `UPDATE purchase_transactions SET ${sets}, updated_at=? WHERE id=?`,
    ).bind(...entries.map(([, value]) => value), now(), transactionId).run();
  }

  async recordEvent(input: {
    applicationId?: string;
    transactionId?: string;
    eventType: string;
    dedupeKey: string;
    payload: Record<string, unknown>;
  }) {
    try {
      await this.db.prepare(
        "INSERT INTO purchase_events(id, application_id, transaction_id, event_type, dedupe_key, payload, created_at) VALUES (?,?,?,?,?,?,?)",
      ).bind(
        id(),
        input.applicationId ?? null,
        input.transactionId ?? null,
        input.eventType,
        input.dedupeKey,
        JSON.stringify(input.payload),
        now(),
      ).run();
      return true;
    } catch {
      return false;
    }
  }

  async enqueueOutbox(transactionId: string, kind: "GRANT" | "ACKNOWLEDGE" | "CONSUME" | "RECONCILE", payload: Record<string, unknown>, delaySeconds = 0) {
    const available = new Date(Date.now() + delaySeconds * 1000).toISOString();
    const time = now();
    await this.db.prepare(
      "INSERT INTO purchase_outbox(id, transaction_id, kind, payload, status, attempts, available_at, last_error, created_at, updated_at) VALUES (?,?,?,?, 'PENDING', 0, ?, NULL, ?, ?)",
    ).bind(id(), transactionId, kind, JSON.stringify(payload), available, time, time).run();
  }

  async listTransactions(filters: {
    applicationId?: string;
    verificationStatus?: string;
    grantStatus?: string;
    q?: string;
    limit: number;
    offset: number;
  }) {
    const clauses: string[] = ["1=1"];
    const args: (string | number)[] = [];
    if (filters.applicationId) { clauses.push("application_id=?"); args.push(filters.applicationId); }
    if (filters.verificationStatus) { clauses.push("verification_status=?"); args.push(filters.verificationStatus); }
    if (filters.grantStatus) { clauses.push("grant_status=?"); args.push(filters.grantStatus); }
    if (filters.q) {
      clauses.push("(player_id LIKE ? OR product_id LIKE ? OR external_transaction_id LIKE ? OR id LIKE ?)");
      const like = `%${filters.q}%`;
      args.push(like, like, like, like);
    }
    const where = clauses.join(" AND ");
    const total = await this.db.prepare(`SELECT count(*) AS n FROM purchase_transactions WHERE ${where}`).bind(...args).first<{ n: number }>();
    const { results } = await this.db.prepare(
      `SELECT id, application_id, platform, product_id, external_transaction_id, player_id, quantity,
              verification_status, grant_status, acknowledgement_status, order_id, created_at, updated_at, last_error
       FROM purchase_transactions WHERE ${where}
       ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    ).bind(...args, filters.limit, filters.offset).all();
    return { total: total?.n ?? 0, items: results ?? [] };
  }

  entitlementsForPlayer(applicationId: string, playerId: string) {
    return this.db.prepare(
      `SELECT product_id, external_transaction_id AS transaction_id, granted_at
       FROM purchase_transactions
       WHERE application_id=? AND player_id=? AND verification_status='VERIFIED'
         AND grant_status='GRANTED' AND refunded_at IS NULL
       ORDER BY granted_at DESC`,
    ).bind(applicationId, playerId).all();
  }

  nudgeOutbox(transactionId: string) {
    const time = now();
    return this.db.prepare(
      "UPDATE purchase_outbox SET available_at=?, updated_at=? WHERE transaction_id=? AND status IN ('PENDING','FAILED')",
    ).bind(time, time, transactionId).run();
  }

  readyOutbox(limit = 25) {
    return this.db.prepare(
      `SELECT * FROM purchase_outbox
       WHERE status IN ('PENDING','FAILED') AND available_at<=?
       ORDER BY available_at ASC LIMIT ?`,
    ).bind(now(), limit).all();
  }
}
