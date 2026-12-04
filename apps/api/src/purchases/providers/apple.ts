import type { ProductType, ProviderVerifyResult, StoreVerificationProvider } from "../types";

/**
 * Fail-closed Apple stub. Stage 1 refuses every verification so unverified
 * App Store transactions can never grant entitlements or currency.
 */
export class AppleVerificationProvider implements StoreVerificationProvider {
  platform = "ios" as const;

  async verify(_input: {
    packageName: string;
    productId: string;
    productType: ProductType;
    purchaseToken: string;
  }): Promise<ProviderVerifyResult> {
    return {
      ok: false,
      code: "APPLE_PROVIDER_UNAVAILABLE",
      message: "Apple App Store Server API verification is not enabled yet.",
    };
  }

  async acknowledge(_input: {
    packageName: string;
    productId: string;
    productType: ProductType;
    purchaseToken: string;
  }): Promise<{ ok: boolean; code?: string }> {
    return { ok: false, code: "APPLE_PROVIDER_UNAVAILABLE" };
  }

  async consume(_input: {
    packageName: string;
    productId: string;
    purchaseToken: string;
  }): Promise<{ ok: boolean; code?: string }> {
    return { ok: false, code: "APPLE_PROVIDER_UNAVAILABLE" };
  }
}
