import { useTranslations } from "next-intl";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Baby, CalendarDays, Gem, GraduationCap, Grid2X2, Moon, Route, Zap } from "lucide-react";
import { Card } from "../design";
import type { Locale, ProductPreview } from "../../types/product";

const icons = { baby: Baby, moon: Moon, route: Route, gem: Gem, grid: Grid2X2, zap: Zap, school: GraduationCap, calendar: CalendarDays };

export function ProductArtwork({ product, preload = false, cover }: { preload?: boolean; cover?: ProductPreview["customIcon"]; product: Pick<ProductPreview, "theme" | "icon" | "category" | "storeListings" | "customIcon"> }) {
  const Icon = icons[product.icon];
  const storeIcon = product.customIcon ?? (product.storeListings?.googlePlay ?? product.storeListings?.appStore)?.icon;
  return <div className={`product-art art-${product.category} ${product.theme}`} aria-hidden="true">
    <span className="art-guide" />
    {cover ? <Image className="product-cover" src={cover.src} width={cover.width} height={cover.height} sizes="(max-width: 760px) 100vw, 45vw" preload={preload} alt={cover.alt.en} />
      : storeIcon ? <Image className="product-store-icon" src={storeIcon.src} width={storeIcon.width} height={storeIcon.height} sizes={preload ? "(max-width: 480px) 88px, 130px" : "76px"} preload={preload} alt="" />
      : <div className="app-tile"><Icon size={39} strokeWidth={1.55} /></div>}
  </div>;
}

export function ProductCard({ product, locale }: { product: ProductPreview; locale: Locale }) {
  const t = useTranslations("catalog");
  return <Card className={`product${product.featured ? " product-featured-card" : ""}`}>
    {product.featured && <span className="product-featured-label">{t("featured")}</span>}
    <ProductArtwork product={product} />
    <div className="product-body">
      <div><h3><Link className="product-name" href={`/${locale}/${product.category}/${product.slug}`}>{product.name}</Link></h3><p>{product.description[locale]}</p></div>
      <span className="icon-button product-link" aria-hidden="true" title={t("details")}><ArrowUpRight size={19} /></span>
    </div>
  </Card>;
}
