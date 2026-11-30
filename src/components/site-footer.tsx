import { ArrowUpRight } from "lucide-react";
import { copy } from "../lib/copy";
import { developerLinks, type Locale } from "../lib/site";
import { Brand } from "./design";

export function SiteFooter({ locale }: { locale: Locale }) {
  const t = copy[locale];
  return <footer className="footer">
    <div className="wrap">
      <div className="footer-inner">
        <Brand />
        <nav className="store-links" aria-label={t.stores}>
          <a href={developerLinks.google}>Google Play <ArrowUpRight size={15} aria-hidden /></a>
          <a href={developerLinks.apple}>App Store <ArrowUpRight size={15} aria-hidden /></a>
        </nav>
      </div>
      <p className="footer-meta">© 2026 MZG Studio. {t.rights}</p>
    </div>
  </footer>;
}
