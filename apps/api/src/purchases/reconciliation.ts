import { now, type Env } from "../env";
import { decryptToken } from "./crypto";
import { PurchaseGrantDispatcher } from "./grant-dispatcher";
import { ProductRegistry } from "./product-registry";
import { GooglePlayVerificationProvider } from "./providers/google-play";
import { PurchaseRepository } from "./repository";
import { authenticateRtdn } from "./rtdn-auth";
import { PurchaseVerificationService } from "./verification-service";

/**
 * Reconciles pending grants / acknowledgements and Google RTDN-style refunds.
 * Does not assume a distributed transaction with app backends.
 */
export class PurchaseReconciliationService {
  private readonly repo: PurchaseRepository;
  private readonly registry: ProductRegistry;
  private readonly grants: PurchaseGrantDispatcher;
  private readonly verification: PurchaseVerificationService;

  constructor(private readonly env: Env, private readonly fetchImpl: typeof fetch = fetch) {
    this.repo = new PurchaseRepository(env.DB);
    this.registry = new ProductRegistry(env.DB);
    this.grants = new PurchaseGrantDispatcher(env, fetchImpl);
    this.verification = new PurchaseVerificationService(env);
  }

  async tick(): Promise<{ outbox: Awaited<ReturnType<PurchaseGrantDispatcher["processReady"]>>; pendingPromoted: number; refunded: number }> {
    const outbox = await this.grants.processReady(40);
    const pendingPromoted = await this.promotePendingPurchases();
    const refunded = await this.scanVerifiedForRefunds();
    return { outbox, pendingPromoted, refunded };
  }

  /**
   * Google Play Real-time Developer Notifications (Pub/Sub push).
   * Auth: OIDC JWT (GOOGLE_RTDN_OIDC_AUDIENCE) or legacy shared bearer secret.
   * Notification payloads are treated as signals only; purchase state is re-checked via Play API when credentials exist.
   */
  async handleGoogleWebhook(rawBody: string, authorization?: string): Promise<{ accepted: boolean; reason?: string }> {
    if (!await authenticateRtdn(authorization, this.env, this.fetchImpl)) {
      return { accepted: false, reason: "UNAUTHORIZED" };
    }

    let message: { message?: { data?: string; messageId?: string } };
    try {
      message = JSON.parse(rawBody) as typeof message;
    } catch {
      return { accepted: false, reason: "INVALID_JSON" };
    }

    const encoded = message.message?.data;
    const messageId = message.message?.messageId ?? crypto.randomUUID();
    if (!encoded) return { accepted: false, reason: "MISSING_DATA" };

    const inserted = await this.repo.recordEvent({
      eventType: "GOOGLE_RTDN",
      dedupeKey: `rtdn:${messageId}`,
      payload: { messageId },
    });
    if (!inserted) return { accepted: true, reason: "DUPLICATE" };

    let notification: {
      packageName?: string;
      oneTimeProductNotification?: { notificationType?: number; purchaseToken?: string; sku?: string };
      voidedPurchaseNotification?: { purchaseToken?: string; orderId?: string };
    };
    try {
      notification = JSON.parse(atob(encoded)) as typeof notification;
    } catch {
      return { accepted: false, reason: "INVALID_PAYLOAD" };
    }

    const token = notification.oneTimeProductNotification?.purchaseToken
      ?? notification.voidedPurchaseNotification?.purchaseToken;
    if (!token || !this.env.RATE_LIMIT_SALT) return { accepted: true };

    const { hashToken } = await import("./crypto");
    const hash = await hashToken(token, this.env.RATE_LIMIT_SALT);
    const applications = await this.registry.listApplications();
    for (const app of applications as { id: string; android_package_name?: string }[]) {
      if (notification.packageName && app.android_package_name && notification.packageName !== app.android_package_name) {
        continue;
      }
      const tx = await this.repo.byTokenHash(app.id, hash);
      if (!tx) continue;

      // notificationType 1 = purchased, 2 = canceled
      const type = notification.oneTimeProductNotification?.notificationType;
      if (notification.voidedPurchaseNotification || type === 2) {
        // Prefer live Play API confirmation when credentials are present.
        if (this.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON && this.env.PURCHASE_TOKEN_SECRET && tx.purchase_token_encrypted) {
          const product = await this.registry.product(tx.application_id, tx.product_id, tx.platform);
          const application = await this.registry.applicationById(tx.application_id);
          if (product && application?.android_package_name) {
            const google = new GooglePlayVerificationProvider(this.env, this.fetchImpl);
            const token = await decryptToken(tx.purchase_token_encrypted, this.env.PURCHASE_TOKEN_SECRET);
            const verified = await google.verify({
              packageName: application.android_package_name,
              productId: product.product_id,
              productType: product.product_type,
              purchaseToken: token,
            });
            if (verified.ok && verified.purchaseState === 0) {
              return { accepted: true, reason: "STILL_ACTIVE" };
            }
          }
        }
        await this.verification.markRefunded(tx.id, "RTDN_VOIDED");
        await this.grants.enqueueRevoke(tx.id, "RTDN_VOIDED");
        return { accepted: true };
      }
      if (type === 1 && tx.verification_status === "PENDING") {
        await this.verification.promotePending(tx.id);
      }
      return { accepted: true };
    }
    return { accepted: true, reason: "NO_MATCH" };
  }

  private async promotePendingPurchases(): Promise<number> {
    const { results } = await this.env.DB.prepare(
      `SELECT id FROM purchase_transactions
       WHERE verification_status='PENDING' AND updated_at < ?
       ORDER BY updated_at ASC LIMIT 20`,
    ).bind(new Date(Date.now() - 30_000).toISOString()).all<{ id: string }>();
    let count = 0;
    for (const row of results ?? []) {
      await this.verification.promotePending(row.id);
      count += 1;
    }
    return count;
  }

  private async scanVerifiedForRefunds(): Promise<number> {
    if (!this.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON || !this.env.PURCHASE_TOKEN_SECRET) return 0;
    const { results } = await this.env.DB.prepare(
      `SELECT id FROM purchase_transactions
       WHERE platform='android' AND verification_status='VERIFIED' AND refunded_at IS NULL
         AND purchase_token_encrypted IS NOT NULL
       ORDER BY updated_at ASC LIMIT 10`,
    ).all<{ id: string }>();

    const google = new GooglePlayVerificationProvider(this.env, this.fetchImpl);
    let refunded = 0;
    for (const row of results ?? []) {
      const tx = await this.repo.byId(row.id);
      if (!tx?.purchase_token_encrypted) continue;
      const application = await this.registry.applicationById(tx.application_id);
      const product = await this.registry.product(tx.application_id, tx.product_id, tx.platform);
      if (!application?.android_package_name || !product) continue;
      const token = await decryptToken(tx.purchase_token_encrypted, this.env.PURCHASE_TOKEN_SECRET);
      const verified = await google.verify({
        packageName: application.android_package_name,
        productId: product.product_id,
        productType: product.product_type,
        purchaseToken: token,
      });
      if (!verified.ok && (verified.code === "PURCHASE_CANCELED" || verified.code === "PURCHASE_NOT_FOUND")) {
        await this.verification.markRefunded(tx.id, verified.code);
        await this.grants.enqueueRevoke(tx.id, verified.code);
        refunded += 1;
      } else if (verified.ok && verified.purchaseState === 1) {
        await this.verification.markRefunded(tx.id, "PURCHASE_STATE_CANCELED");
        await this.grants.enqueueRevoke(tx.id, "PURCHASE_STATE_CANCELED");
        refunded += 1;
      }
      await this.env.DB.prepare("UPDATE purchase_transactions SET updated_at=? WHERE id=?").bind(now(), tx.id).run();
    }
    return refunded;
  }
}
