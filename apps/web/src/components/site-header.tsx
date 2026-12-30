"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowUpRight, Menu, Moon, Sun, X } from "lucide-react";
import { Brand, ButtonLink } from "./design";
import { categories } from "../types/product";
import type { Locale } from "../lib/site";
import { themeKey } from "../lib/theme";

const studioLinks = ["studio", "services"] as const;

// Reload the localized document so its language and saved theme are set before paint.
function LanguageLinks({ locale, localePath }: { locale: Locale; localePath: string }) {
  const t = useTranslations("common");
  return <nav className="language" aria-label={t("languages")}>
    {(["en", "tr"] as const).map((language) => <a key={language} href={`/${language}${localePath}`} hrefLang={language} lang={language} aria-label={language === "en" ? "English" : "Türkçe"} aria-current={locale === language ? "page" : undefined}>
      {language.toUpperCase()}
    </a>)}
  </nav>;
}

function ThemeToggle() {
  const t = useTranslations("common");
  function toggle() {
    const root = document.documentElement;
    const next = root.dataset.theme === "light" ? "dark" : "light";
    root.dataset.theme = next;
    try { localStorage.setItem(themeKey, next); } catch { /* Keep the current page usable if storage is blocked. */ }
  }

  return <button type="button" className="icon-button theme-toggle" onClick={toggle}>
    <span className="show-on-dark"><Sun size={17} aria-hidden /><span className="sr-only">{t("lightTheme")}</span></span>
    <span className="show-on-light"><Moon size={17} aria-hidden /><span className="sr-only">{t("darkTheme")}</span></span>
  </button>;
}

export function SiteHeader({ locale, localePath = "" }: { locale: Locale; localePath?: string }) {
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const t = useTranslations("common");
  const catalog = useTranslations("catalog");
  const home = localePath ? `/${locale}` : "";

  return <header className="site-header" id="top" onKeyDown={(event) => {
    if (event.key === "Escape" && open) {
      setOpen(false);
      menuButton.current?.focus();
    }
  }}>
    <div className="wrap header-inner">
      <Brand href={home || "#top"} />
      <nav className="primary-nav" aria-label={t("navigation")}>
        <a href={`${home}#services`}>{t("navServices")}</a>
        <a href={`${home}#work`}>{t("navProducts")}</a>
        <a href={`${home}#studio`}>{t("navStudio")}</a>
        <Link href={`/${locale}/portfolio`}>{t("navPortfolio")}</Link>
      </nav>
      <div className="header-actions">
        <LanguageLinks locale={locale} localePath={localePath} />
        <ThemeToggle />
        <button ref={menuButton} type="button" className="icon-button menu-toggle" aria-expanded={open} aria-controls="site-navigation" aria-label={open ? t("closeMenu") : t("openMenu")} onClick={() => setOpen(!open)}>
          {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
        </button>
        <ButtonLink variant="secondary" className="header-contact" href={`${home}#contact`}>{t("contact")}<ArrowUpRight size={15} aria-hidden /></ButtonLink>
      </div>
      <nav id="site-navigation" className="nav" data-open={open} aria-label={t("navigation")}>
        {categories.map((category) => <Link key={category} href={`/${locale}/${category}`} onClick={() => setOpen(false)}>{catalog(`categories.${category}`)}</Link>)}
        {studioLinks.map((id) => <a key={id} href={`${home}#${id}`} onClick={() => setOpen(false)}>{id === "studio" ? t("navStudio") : t("navServices")}</a>)}
        <Link href={`/${locale}/portfolio`} onClick={() => setOpen(false)}>{t("navPortfolio")}</Link>
        <a className="mobile-contact" href={`${home}#contact`} onClick={() => setOpen(false)}>{t("contact")}</a>
      </nav>
    </div>
  </header>;
}
