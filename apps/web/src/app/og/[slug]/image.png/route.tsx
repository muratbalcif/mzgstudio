import { ImageResponse } from "next/og";
import { publishedProducts } from "../../../../data/products";
import { markPath } from "../../../../lib/brand";

export const dynamic = "force-static";
export const dynamicParams = false;
export function generateStaticParams() {
  return publishedProducts.map(({ slug }) => ({ slug }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = publishedProducts.find((item) => item.slug === slug);
  if (!product) return new Response(null, { status: 404 });
  return new ImageResponse(
    <div style={{ display: "flex", background: "#090B14", color: "#F8FAFC", width: "100%", height: "100%", padding: 72, flexDirection: "column", justifyContent: "space-between", borderTop: "12px solid #7C3AED" }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", fontSize: 31 }}>
        <svg width="50" height="50" viewBox="0 0 96 96"><path d={markPath} fill="#B6A0FF" fillRule="evenodd" /></svg>
        MZG Studio
      </div>
      <div style={{ display: "flex", color: "#F8FAFC", fontSize: 82, fontWeight: 700 }}>{product.name}</div>
      <div style={{ display: "flex", color: "#B6A0FF", fontSize: 28 }}>mzgstudio.com</div>
    </div>,
    { width: 1200, height: 630 },
  );
}
