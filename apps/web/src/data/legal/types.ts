import type { Localized } from "../../types/product";

export const legalKinds = ["privacy", "terms", "support", "account-deletion", "cookies", "faq"] as const;
export type LegalKind = (typeof legalKinds)[number];

export interface LegalVersion {
  version: string;
  updated: string;
  effective?: string;
  sourceUpdated?: string;
  sources?: readonly { href: string; label: Localized<string> }[];
  body: readonly Localized<string>[];
  review?: Localized<string>;
}

export type ProductLegal = Partial<Record<LegalKind, LegalVersion>>;

export const storeSupport = "mailto:muratbalci269@gmail.com";
export const supportSource = (href: string, en: string, tr: string) => ({ href, label: { en, tr } });
export const text = (en: string, tr: string) => ({ en, tr });

export function v1(content: Omit<LegalVersion, "version" | "updated">): LegalVersion {
  return { version: "1.0", updated: "2026-12-01", ...content };
}

export const terms = v1({
  body: [],
  review: text("Product-specific terms have not been verified. Use the product support page for questions about the applicable terms.", "Ürüne özel kullanım koşulları doğrulanamadı. Geçerli koşullarla ilgili sorularınızı ürün destek sayfasından iletin."),
});

export const privacySource = (href: string) => supportSource(href, "Product’s published privacy page", "Ürünün yayımlanmış gizlilik sayfası");
export const emailSource = (href = storeSupport) => supportSource(href, "Email support", "Destek ekibine e-posta gönder");
