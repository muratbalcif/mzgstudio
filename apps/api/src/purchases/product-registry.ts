import type { PurchaseApplication, PurchaseProduct, Platform, ProductType } from "./types";

export class ProductRegistry {
  constructor(private readonly db: D1Database) {}

  async applicationBySlug(slug: string): Promise<PurchaseApplication | null> {
    return this.db.prepare(
      "SELECT id, slug, display_name, android_package_name, ios_bundle_id, grant_base_url, active FROM purchase_applications WHERE slug=? AND active=1",
    ).bind(slug).first<PurchaseApplication>();
  }

  async applicationById(id: string): Promise<PurchaseApplication | null> {
    return this.db.prepare(
      "SELECT id, slug, display_name, android_package_name, ios_bundle_id, grant_base_url, active FROM purchase_applications WHERE id=? AND active=1",
    ).bind(id).first<PurchaseApplication>();
  }

  async product(applicationId: string, productId: string, platform: Platform): Promise<PurchaseProduct | null> {
    const row = await this.db.prepare(
      `SELECT id, application_id, product_id, platform, product_type, entitlement_ids, coin_amount, active
       FROM purchase_products
       WHERE application_id=? AND product_id=? AND active=1
         AND (platform='both' OR platform=?)`,
    ).bind(applicationId, productId, platform).first<{
      id: string; application_id: string; product_id: string; platform: string; product_type: ProductType;
      entitlement_ids: string; coin_amount: number; active: number;
    }>();
    if (!row) return null;
    return {
      ...row,
      entitlement_ids: JSON.parse(row.entitlement_ids) as string[],
    };
  }

  async listProducts(applicationId?: string) {
    const query = applicationId
      ? this.db.prepare("SELECT * FROM purchase_products WHERE application_id=? ORDER BY product_id").bind(applicationId)
      : this.db.prepare("SELECT * FROM purchase_products ORDER BY application_id, product_id");
    const { results } = await query.all();
    return results ?? [];
  }

  async listApplications() {
    const { results } = await this.db.prepare(
      "SELECT * FROM purchase_applications ORDER BY display_name",
    ).all();
    return results ?? [];
  }
}
