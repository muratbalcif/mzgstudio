import type { Env } from "../../env";
import type { ProductType, ProviderVerifyResult, StoreVerificationProvider } from "../types";

type ServiceAccount = {
  client_email: string;
  private_key: string;
  token_uri?: string;
};

/**
 * Google Play Developer API verifier (Android Publisher).
 * Uses a service-account JWT exchanged for an OAuth access token — Workers compatible.
 */
export class GooglePlayVerificationProvider implements StoreVerificationProvider {
  platform = "android" as const;
  private accessToken?: { value: string; expiresAt: number };

  constructor(private readonly env: Env, private readonly fetchImpl: typeof fetch = fetch) {}

  async verify(input: {
    packageName: string;
    productId: string;
    productType: ProductType;
    purchaseToken: string;
  }): Promise<ProviderVerifyResult> {
    if (!this.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON) {
      return { ok: false, code: "GOOGLE_CREDENTIALS_MISSING", message: "Google Play credentials are not configured." };
    }
    try {
      const token = await this.token();
      const path = input.productType === "SUBSCRIPTION"
        ? `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(input.packageName)}/purchases/subscriptions/${encodeURIComponent(input.productId)}/tokens/${encodeURIComponent(input.purchaseToken)}`
        : `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(input.packageName)}/purchases/products/${encodeURIComponent(input.productId)}/tokens/${encodeURIComponent(input.purchaseToken)}`;
      const response = await this.fetchImpl(path, { headers: { Authorization: `Bearer ${token}` } });
      if (response.status === 404) {
        return { ok: false, code: "PURCHASE_NOT_FOUND", message: "Purchase token was not found for this package/product." };
      }
      if (!response.ok) {
        return { ok: false, code: "GOOGLE_API_ERROR", message: `Google Play returned ${response.status}`, retryable: response.status >= 500 };
      }
      const body = await response.json() as Record<string, unknown>;
      if (input.productType === "SUBSCRIPTION") {
        return { ok: false, code: "SUBSCRIPTION_UNSUPPORTED", message: "Subscriptions are not enabled in stage 1." };
      }
      const purchaseState = Number(body.purchaseState ?? -1);
      const quantity = Math.max(1, Number(body.quantity ?? 1));
      const acknowledgementState = Number(body.acknowledgementState ?? 0);
      const orderId = typeof body.orderId === "string" ? body.orderId : undefined;
      const externalTransactionId = orderId || `${input.productId}:${input.purchaseToken.slice(0, 24)}`;
      // 0 purchased, 1 canceled, 2 pending
      if (purchaseState === 1) {
        return { ok: false, code: "PURCHASE_CANCELED", message: "Purchase was canceled or refunded." };
      }
      if (purchaseState === 2) {
        return {
          ok: true,
          externalTransactionId,
          orderId,
          quantity,
          purchaseState,
          pending: true,
          acknowledged: acknowledgementState === 1,
        };
      }
      if (purchaseState !== 0) {
        return { ok: false, code: "PURCHASE_STATE_INVALID", message: "Unexpected purchase state." };
      }
      return {
        ok: true,
        externalTransactionId,
        orderId,
        quantity,
        purchaseState,
        pending: false,
        acknowledged: acknowledgementState === 1,
      };
    } catch {
      return { ok: false, code: "GOOGLE_VERIFY_FAILED", message: "Google Play verification failed.", retryable: true };
    }
  }

  async acknowledge(input: {
    packageName: string;
    productId: string;
    productType: ProductType;
    purchaseToken: string;
  }): Promise<{ ok: boolean; code?: string }> {
    if (input.productType === "SUBSCRIPTION") return { ok: false, code: "SUBSCRIPTION_UNSUPPORTED" };
    const token = await this.token();
    const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(input.packageName)}/purchases/products/${encodeURIComponent(input.productId)}/tokens/${encodeURIComponent(input.purchaseToken)}:acknowledge`;
    const response = await this.fetchImpl(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    if (response.ok) return { ok: true };
    // Google answers 400 both for "already acknowledged" and for real errors: trust only the purchase record.
    if (response.status === 400 && (await this.purchaseRecord(input))?.acknowledgementState === 1) return { ok: true };
    return { ok: false, code: `ACK_${response.status}` };
  }

  async consume(input: {
    packageName: string;
    productId: string;
    purchaseToken: string;
  }): Promise<{ ok: boolean; code?: string }> {
    const token = await this.token();
    const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(input.packageName)}/purchases/products/${encodeURIComponent(input.productId)}/tokens/${encodeURIComponent(input.purchaseToken)}:consume`;
    const response = await this.fetchImpl(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.ok) return { ok: true };
    // A 400 is only success when Play itself reports the purchase as consumed; otherwise retry, or the pack stays owned.
    if (response.status === 400 && (await this.purchaseRecord(input))?.consumptionState === 1) return { ok: true };
    return { ok: false, code: `CONSUME_${response.status}` };
  }

  private async purchaseRecord(input: { packageName: string; productId: string; purchaseToken: string }) {
    const token = await this.token();
    const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(input.packageName)}/purchases/products/${encodeURIComponent(input.productId)}/tokens/${encodeURIComponent(input.purchaseToken)}`;
    const response = await this.fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) return null;
    const body = await response.json() as Record<string, unknown>;
    return { acknowledgementState: Number(body.acknowledgementState ?? 0), consumptionState: Number(body.consumptionState ?? 0) };
  }

  private account(): ServiceAccount {
    const raw = this.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
    if (!raw) throw new Error("missing credentials");
    const parsed = JSON.parse(raw) as ServiceAccount;
    if (!parsed.client_email || !parsed.private_key) throw new Error("invalid credentials");
    return parsed;
  }

  private async token(): Promise<string> {
    if (this.accessToken && this.accessToken.expiresAt > Date.now() + 60_000) return this.accessToken.value;
    const account = this.account();
    const now = Math.floor(Date.now() / 1000);
    const header = btoa(JSON.stringify({ alg: "RS256", typ: "JWT" })).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    const claim = btoa(JSON.stringify({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/androidpublisher",
      aud: account.token_uri || "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    const unsigned = `${header}.${claim}`;
    const key = await crypto.subtle.importKey(
      "pkcs8",
      pemToArrayBuffer(account.private_key),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
    const signed = `${unsigned}.${bufferToBase64Url(signature)}`;
    const response = await this.fetchImpl(account.token_uri || "https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: signed,
      }),
    });
    if (!response.ok) throw new Error("token exchange failed");
    const body = await response.json() as { access_token: string; expires_in: number };
    this.accessToken = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    return body.access_token;
  }
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const cleaned = pem.replace(/-----BEGIN [^-]+-----/, "").replace(/-----END [^-]+-----/, "").replace(/\s+/g, "");
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}
