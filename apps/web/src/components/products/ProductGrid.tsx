import type { Category, Locale, ProductPreview } from "../../types/product";
import { ProductCard } from "./ProductCard";

export function ProductGrid({ products, locale, category }: { products: readonly ProductPreview[]; locale: Locale; category?: Category }) {
  return <div className={`products ${category ? `${category}-grid` : ""}`}>
    {products.map((product) => <ProductCard key={product.slug} product={product} locale={locale} />)}
  </div>;
}
