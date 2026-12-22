import { id } from "../env";
import type { Env } from "../env";
import { decryptToken, encryptToken, hashToken } from "./crypto";
import { ProductRegistry } from "./product-registry";
import { AppleVerificationProvider } from "./providers/apple";
import { GooglePlayVerificationProvider } from "./providers/google-play";
import { PurchaseRepository, type TransactionRow } from "./repository";
import type { Platform, PurchaseProduct, StoreVerificationProvider, VerifyRequest } from "./types";

export type VerifyOutcome =
  | { status: "VERIFIED" | "PENDING" | "ALREADY_PROCESSED"; transactionId: string; grantStatus: string; productId: string }
  | { status: "REJECTED"; code: string; message: string; transactionId?: string };

export class PurchaseVerificationService {
  private readonly registry: ProductRegistry;
  private readonly repo: PurchaseRepository;
  private readonly providers: Record<Platform, StoreVerificationProvider>;

  constructor(
    private readonly env: Env,
    providers?: Partial<Record<Platform, StoreVerificationProvider>>,
  ) {
    this.registry = new ProductRegistry(env.DB);
    this.repo = new PurchaseRepository(env.DB);
    this.providers = {
      android: providers?.android ?? new GooglePlayVerificationProvider(env),
      ios: providers?.ios ?? new AppleVerificationProvider(),
    };
  }

  async verify(playerId: string, request: VerifyRequest): Promise<VerifyOutcome> {
    if (!this.env.PURCHASE_TOKEN_SECRET || !this.env.RATE_LIMIT_SALT) {
      return { status: "REJECTED", code: "PURCHASE_SERVICE_UNCONFIGURED", message: "Purchase verification is not configured." };
    }

    const application = await this.registry.applicationById(request.applicationId)
      ?? await this.registry.applicationBySlug(request.applicationId);
    if (!application) {
      return { status: "REJECTED", code: "UNKNOWN_APPLICATION", message: "Application is not registered." };
    }

    const product = await this.registry.product(application.id, request.productId, request.platform);
    if (!product) {
      return { status: "REJECTED", code: "INVALID_PRODUCT", message: "Product is not registered for this application." };
    }

    const packageName = request.platform === "android"
      ? application.android_package_name
      : application.ios_bundle_id;
    if (!packageName) {
      return { status: "REJECTED", code: "PACKAGE_UNCONFIGURED", message: "Store package identity is missing." };
    }

    const tokenHash = await hashToken(request.purchaseToken, this.env.RATE_LIMIT_SALT);
    const existing = await this.repo.byTokenHash(application.id, tokenHash);
    if (existing) {
      if (existing.player_id === playerId && existing.verification_status === "VERIFIED") {
        // The client still holds this purchase (e.g. ITEM_ALREADY_OWNED): finish grant/consume now instead of after backoff.
        await this.repo.nudgeOutbox(existing.id);
      }
      return this.replayExisting(existing, playerId);
    }

    const provider = this.providers[request.platform];
    const verified = await provider.verify({
      packageName,
      productId: product.product_id,
      productType: product.product_type,
      purchaseToken: request.purchaseToken,
    });

    if (!verified.ok) {
      await this.repo.recordEvent({
        applicationId: application.id,
        eventType: "VERIFY_REJECTED",
        dedupeKey: `reject:${application.id}:${tokenHash}:${verified.code}:${id()}`,
        payload: { code: verified.code, productId: product.product_id, platform: request.platform },
      });
      return { status: "REJECTED", code: verified.code, message: verified.message };
    }

    const tokenEncrypted = await encryptToken(request.purchaseToken, this.env.PURCHASE_TOKEN_SECRET);
    let transactionId: string;
    try {
      transactionId = await this.repo.insertPending({
        applicationId: application.id,
        platform: request.platform,
        productId: product.product_id,
        externalTransactionId: verified.externalTransactionId,
        tokenHash,
        tokenEncrypted,
        playerId,
        quantity: verified.quantity,
        verificationStatus: verified.pending ? "PENDING" : "VERIFIED",
        grantStatus: verified.pending ? "NOT_REQUIRED" : "PENDING",
        acknowledgementStatus: verified.pending
          ? "NOT_REQUIRED"
          : product.product_type === "CONSUMABLE" ? "PENDING" : "PENDING",
        orderId: verified.orderId,
        purchaseState: verified.purchaseState,
      });
    } catch (error) {
      // A new token for an already stored purchase (StoreKit re-signs the same transaction) hits the external-id unique key.
      const raced = await this.repo.byTokenHash(application.id, tokenHash)
        ?? await this.repo.byExternalId(application.id, request.platform, verified.externalTransactionId);
      if (raced) return this.replayExisting(raced, playerId);
      throw error;
    }

    if (verified.pending) {
      await this.repo.recordEvent({
        applicationId: application.id,
        transactionId,
        eventType: "VERIFY_PENDING",
        dedupeKey: `pending:${transactionId}`,
        payload: { productId: product.product_id },
      });
      return {
        status: "PENDING",
        transactionId,
        grantStatus: "NOT_REQUIRED",
        productId: product.product_id,
      };
    }

    await this.repo.updateStatus(transactionId, {
      verification_status: "VERIFIED",
      verified_at: new Date().toISOString(),
    });
    await this.repo.recordEvent({
      applicationId: application.id,
      transactionId,
      eventType: "VERIFY_OK",
      dedupeKey: `verify:${transactionId}`,
      payload: { productId: product.product_id, quantity: verified.quantity },
    });
    await this.enqueueGrant(transactionId, application.id, playerId, product, verified.quantity);

    return {
      status: "VERIFIED",
      transactionId,
      grantStatus: "PENDING",
      productId: product.product_id,
    };
  }

  async restore(playerId: string, applicationId: string) {
    const application = await this.registry.applicationById(applicationId)
      ?? await this.registry.applicationBySlug(applicationId);
    if (!application) return { entitlements: [] as unknown[] };
    const { results } = await this.repo.entitlementsForPlayer(application.id, playerId);
    return { entitlements: results ?? [] };
  }

  async entitlements(playerId: string, applicationId: string) {
    return this.restore(playerId, applicationId);
  }

  async transactionForPlayer(transactionId: string, playerId: string) {
    const row = await this.repo.byId(transactionId);
    if (!row || row.player_id !== playerId) return null;
    return {
      id: row.id,
      applicationId: row.application_id,
      platform: row.platform,
      productId: row.product_id,
      quantity: row.quantity,
      verificationStatus: row.verification_status,
      grantStatus: row.grant_status,
      acknowledgementStatus: row.acknowledgement_status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      grantedAt: row.granted_at,
      refundedAt: row.refunded_at,
    };
  }

  /** Used by reconciliation / RTDN when a pending purchase becomes purchased. */
  async promotePending(transactionId: string): Promise<void> {
    const row = await this.repo.byId(transactionId);
    if (!row || row.verification_status !== "PENDING") return;
    if (!row.purchase_token_encrypted || !this.env.PURCHASE_TOKEN_SECRET) return;
    const application = await this.registry.applicationById(row.application_id);
    const product = await this.registry.product(row.application_id, row.product_id, row.platform);
    if (!application || !product) return;
    const packageName = row.platform === "android" ? application.android_package_name : application.ios_bundle_id;
    if (!packageName) return;
    const token = await decryptToken(row.purchase_token_encrypted, this.env.PURCHASE_TOKEN_SECRET);
    const verified = await this.providers[row.platform].verify({
      packageName,
      productId: product.product_id,
      productType: product.product_type,
      purchaseToken: token,
    });
    if (!verified.ok || verified.pending) return;
    if (verified.purchaseState === 1) {
      await this.markRefunded(row.id, "CANCELED");
      return;
    }
    await this.repo.updateStatus(row.id, {
      verification_status: "VERIFIED",
      grant_status: "PENDING",
      verified_at: new Date().toISOString(),
      order_id: verified.orderId ?? row.order_id,
      purchase_state: verified.purchaseState,
      external_transaction_id: verified.externalTransactionId,
    });
    await this.enqueueGrant(row.id, application.id, row.player_id, product, verified.quantity);
  }

  async markRefunded(transactionId: string, reason: string) {
    const time = new Date().toISOString();
    await this.repo.updateStatus(transactionId, {
      verification_status: "REFUNDED",
      refunded_at: time,
      last_error: reason,
    });
    await this.repo.recordEvent({
      transactionId,
      eventType: "REFUND",
      dedupeKey: `refund:${transactionId}:${reason}`,
      payload: { reason },
    });
  }

  private async enqueueGrant(
    transactionId: string,
    applicationId: string,
    playerId: string,
    product: PurchaseProduct,
    quantity: number,
  ) {
    const payload = {
      transactionId,
      applicationId,
      playerId,
      productId: product.product_id,
      productType: product.product_type,
      entitlementIds: product.entitlement_ids,
      coinAmount: product.coin_amount * quantity,
      quantity,
      idempotencyKey: `grant:${transactionId}`,
    };
    await this.repo.enqueueOutbox(transactionId, "GRANT", payload);
  }

  private replayExisting(existing: TransactionRow, playerId: string): VerifyOutcome {
    if (existing.player_id !== playerId) {
      return {
        status: "REJECTED",
        code: "PURCHASE_OWNER_MISMATCH",
        message: "Purchase token is already bound to another player.",
        transactionId: existing.id,
      };
    }
    if (existing.verification_status === "PENDING") {
      return {
        status: "PENDING",
        transactionId: existing.id,
        grantStatus: existing.grant_status,
        productId: existing.product_id,
      };
    }
    if (existing.verification_status === "REFUNDED" || existing.verification_status === "REVOKED") {
      return {
        status: "REJECTED",
        code: "PURCHASE_REVOKED",
        message: "Purchase was refunded or revoked.",
        transactionId: existing.id,
      };
    }
    if (existing.verification_status === "REJECTED") {
      return {
        status: "REJECTED",
        code: "PURCHASE_REJECTED",
        message: "Purchase was previously rejected.",
        transactionId: existing.id,
      };
    }
    return {
      status: "ALREADY_PROCESSED",
      transactionId: existing.id,
      grantStatus: existing.grant_status,
      productId: existing.product_id,
    };
  }
}
