import type { Category, Locale, Product } from "../../types/product";
import { ProductCard } from "./ProductCard";

export function ProductGrid({ products, locale, category }: { products: readonly Product[]; locale: Locale; category?: Category }) {
  return <div className={`products ${category ? `${category}-grid` : ""}`}>
    {products.map((product) => <ProductCard key={product.slug} product={product} locale={locale} />)}
  </div>;
}
