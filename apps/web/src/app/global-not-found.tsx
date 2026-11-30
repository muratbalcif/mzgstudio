import type { Metadata } from "next";
import Link from "next/link";
import { systemMessages } from "../i18n/legal";
import "./globals.css";

export const metadata: Metadata = { title: "404 | MZG Studio", robots: { index: false, follow: false } };

export default function GlobalNotFound() {
  return <html lang="en"><body><main className="wrap error-panel">
    <h1>{systemMessages.en.missing}</h1>
    <p lang="tr">{systemMessages.tr.missing}</p>
    <div className="buttons">
      <Link className="button button-primary" href="/en" hrefLang="en">{systemMessages.en.home}</Link>
      <Link className="button button-secondary" href="/tr" hrefLang="tr" lang="tr">{systemMessages.tr.home}</Link>
    </div>
  </main></body></html>;
}
