import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { Locale } from "../types/product";
import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";

export function CatalogShell({ children, locale, localePath }: { children: ReactNode; locale: Locale; localePath: string }) {
  const t = useTranslations("common");
  return <>
    <a href="#main" className="skip">{t("skip")}</a>
    <SiteHeader locale={locale} localePath={localePath} />
    <main id="main" tabIndex={-1} className="wrap catalog-main">{children}</main>
    <SiteFooter locale={locale} />
  </>;
}
