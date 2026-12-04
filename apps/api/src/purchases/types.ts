export type Platform = "android" | "ios";
export type ProductType = "NON_CONSUMABLE" | "CONSUMABLE" | "SUBSCRIPTION";
export type VerificationStatus = "PENDING" | "VERIFIED" | "REJECTED" | "REFUNDED" | "REVOKED" | "EXPIRED";
export type GrantStatus = "NOT_REQUIRED" | "PENDING" | "GRANTED" | "FAILED" | "RETRYING";
export type AckStatus = "NOT_REQUIRED" | "PENDING" | "ACKNOWLEDGED" | "CONSUMED" | "FAILED";

export type PurchaseApplication = {
  id: string;
  slug: string;
  display_name: string;
  android_package_name: string | null;
  ios_bundle_id: string | null;
  grant_base_url: string | null;
  active: number;
};

export type PurchaseProduct = {
  id: string;
  application_id: string;
  product_id: string;
  platform: string;
  product_type: ProductType;
  entitlement_ids: string[];
  coin_amount: number;
  active: number;
};

export type VerifyRequest = {
  applicationId: string;
  platform: Platform;
  productId: string;
  purchaseToken: string;
};

export type ProviderVerifyResult =
  | {
      ok: true;
      externalTransactionId: string;
      orderId?: string;
      quantity: number;
      purchaseState: number;
      pending: boolean;
      acknowledged: boolean;
      raw?: Record<string, unknown>;
    }
  | { ok: false; code: string; message: string; retryable?: boolean };

export type StoreVerificationProvider = {
  platform: Platform;
  verify(input: {
    packageName: string;
    productId: string;
    productType: ProductType;
    purchaseToken: string;
  }): Promise<ProviderVerifyResult>;
  acknowledge(input: {
    packageName: string;
    productId: string;
    productType: ProductType;
    purchaseToken: string;
  }): Promise<{ ok: boolean; code?: string }>;
  consume(input: {
    packageName: string;
    productId: string;
    purchaseToken: string;
  }): Promise<{ ok: boolean; code?: string }>;
};
