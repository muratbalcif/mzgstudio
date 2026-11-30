import type { ReactNode } from "react";
import { copy } from "../lib/copy";
import type { Locale } from "../types/product";
import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";

export function CatalogShell({ children, locale, localePath }: { children: ReactNode; locale: Locale; localePath: string }) {
  return <>
    <a href="#main" className="skip">{copy[locale].skip}</a>
    <SiteHeader locale={locale} localePath={localePath} />
    <main id="main" className="wrap catalog-main">{children}</main>
    <SiteFooter locale={locale} />
  </>;
}
