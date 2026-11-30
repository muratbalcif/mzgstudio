import "../fonts.css";
import "../globals.css";

export default function RedirectLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en">
    <head><meta httpEquiv="refresh" content="0; url=/en" /></head>
    <body>{children}</body>
  </html>;
}
