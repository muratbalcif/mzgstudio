import { mkdir, rm, writeFile } from "node:fs/promises";
import sharp from "sharp";

const api = process.env.PUBLICATION_API;
const token = process.env.PUBLICATION_BUILD_TOKEN;
if (!!api !== !!token) throw new Error("Set both PUBLICATION_API and PUBLICATION_BUILD_TOKEN.");
const output = "src/data/generated-publication.json";
await rm("public/publication.json", { force: true });
await rm("public/products/cms", { force: true, recursive: true });
if (!api) {
  await writeFile(output, "null\n");
} else {
  const origin = new URL(new URL(api).origin); // API serves /api/v1 at the root; drop any path in PUBLICATION_API
  if (origin.protocol !== "https:" && !["localhost","127.0.0.1"].includes(origin.hostname)) throw new Error("Use HTTPS for the publication API.");
  const headers = { authorization: `Bearer ${token}` };
  async function request(path) {
    const result = await fetch(new URL(path,origin),{headers,redirect:"error",signal:AbortSignal.timeout(15000)});
    if(!result.ok){
      // Error code only (e.g. NOT_FOUND = bad token/host, NO_PUBLICATION = nothing published); never log headers.
      const code=await result.json().then((body)=>body?.error,()=>undefined);
      throw new Error(`Publication API returned HTTP ${result.status}${code?` (${code})`:""} for ${new URL(path,origin)}`);
    }
    return result;
  }
  const snapshot = await (await request("/api/v1/build/snapshot")).json();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(snapshot.id) || !Array.isArray(snapshot.products) || !snapshot.products.length ||
    snapshot.products.some((product) => product.status !== "PUBLISHED") || !snapshot.legal || typeof snapshot.appAds !== "string") {
    throw new Error("Invalid published snapshot.");
  }
  await mkdir("public/products/cms",{recursive:true});
  for(const item of snapshot.media ?? []){
    if(!uuid.test(item.id)) throw new Error("Invalid media identifier.");
    const result=await request(`/api/v1/build/media/${item.id}`);
    const bytes=Buffer.from(await result.arrayBuffer());
    const {info}=await sharp(bytes,{limitInputPixels:16_000_000}).rotate().resize({width:1440,height:1440,fit:"inside",withoutEnlargement:true}).webp({quality:85}).toFile(`public/products/cms/${item.id}.webp`).then((info)=>({info}));
    item.width=info.width;
    item.height=info.height;
  }
  await writeFile(output,JSON.stringify(snapshot));
  await writeFile("public/publication.json",JSON.stringify({id:snapshot.id})+"\n");
}
