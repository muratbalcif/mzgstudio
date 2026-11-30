import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Baby, CalendarDays, Gem, GraduationCap, Grid2X2, Moon, Route, Zap } from "lucide-react";
import { Card } from "../design";
import { catalogCopy } from "../../lib/catalog-copy";
import type { Locale, Product } from "../../types/product";

const icons = { baby: Baby, moon: Moon, route: Route, gem: Gem, grid: Grid2X2, zap: Zap, school: GraduationCap, calendar: CalendarDays };

export function ProductArtwork({ product }: { product: Pick<Product, "theme" | "icon" | "category" | "storeListings"> }) {
  const Icon = icons[product.icon];
  const storeIcon = (product.storeListings?.googlePlay ?? product.storeListings?.appStore)?.icon;
  return <div className={`product-art art-${product.category} ${product.theme}`} aria-hidden="true">
    <span className="art-guide" />
    {storeIcon ? <Image className="product-store-icon" src={storeIcon.src} width={storeIcon.width} height={storeIcon.height} sizes="(max-width: 480px) 88px, 130px" alt="" />
      : <div className="app-tile"><Icon size={39} strokeWidth={1.55} /></div>}
  </div>;
}

export function ProductCard({ product, locale }: { product: Product; locale: Locale }) {
  return <Card className="product">
    <ProductArtwork product={product} />
    <div className="product-body">
      <div><h3><Link className="product-name" href={`/${locale}/${product.category}/${product.slug}`}>{product.name}</Link></h3><p>{product.description[locale]}</p></div>
      <span className="icon-button product-link" aria-hidden="true" title={catalogCopy[locale].details}><ArrowUpRight size={19} /></span>
    </div>
  </Card>;
}
