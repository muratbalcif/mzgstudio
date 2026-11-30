import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "MZG Studio", robots: { index: false, follow: true } };

export default function Home() {
  return <main className="wrap error-panel">
    <h1>MZG Studio</h1>
    <nav className="buttons" aria-label="Language / Dil">
      <Link className="button button-primary" href="/en" hrefLang="en">English</Link>
      <Link className="button button-secondary" href="/tr" hrefLang="tr" lang="tr">Türkçe</Link>
    </nav>
  </main>;
}
