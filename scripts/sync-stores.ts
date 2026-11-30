import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import sharp from "sharp";
import { importedSlug } from "../src/data/store-identities";
import type { Store, StoreCache, StoreListing } from "../src/types/store";
import { discoverApple, readApple } from "./stores/apple";
import { discoverGooglePlay, readGooglePlay } from "./stores/google-play";
import { request, type RemoteListing } from "./stores/shared";

const cacheFile = "src/data/store-cache.json";
const adapters = {
  googlePlay: { discover: discoverGooglePlay, read: readGooglePlay },
  appStore: { discover: discoverApple, read: readApple },
};
const stores = Object.keys(adapters) as Store[];
const maxAssetBytes = 12_000_000;

async function atomicWrite(path: string, contents: Buffer | string) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await mkdir(dirname(path), { recursive: true });
  try {
    await writeFile(temporary, contents, { flag: "wx" });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

function allowedAsset(url: URL, store: Store) {
  return url.protocol === "https:" && !url.username && !url.password && !url.port && (
    store === "googlePlay"
      ? ["play-lh.googleusercontent.com", "lh3.googleusercontent.com"].includes(url.hostname)
      : /^is\d+-ssl\.mzstatic\.com$/.test(url.hostname)
  );
}

async function downloadAsset(remoteUrl: string, store: Store, slug: string, label: string, maxSize: number) {
  if (!allowedAsset(new URL(remoteUrl), store)) throw new Error(`Unexpected ${store} image origin`);
  const response = await request(remoteUrl, "error");
  if (!allowedAsset(new URL(response.url), store) || !response.body || Number(response.headers.get("content-length")) > maxAssetBytes) {
    throw new Error(`Invalid ${store} image response`);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxAssetBytes) throw new Error(`${store} image exceeds download limit`);
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }

  const image = sharp(Buffer.concat(chunks), { limitInputPixels: 25_000_000 });
  const { format } = await image.metadata();
  if (format !== "jpeg" && format !== "png" && format !== "webp") throw new Error(`Unsupported ${store} image format: ${format}`);
  const { data, info } = await image.resize({ width: maxSize, height: maxSize, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 88 }).toBuffer({ resolveWithObject: true });
  const hash = createHash("sha256").update(data).digest("hex").slice(0, 16);
  const src = `/products/${slug}/${store}/${label}-${hash}.webp` as const;
  const localPath = join("public", src);
  try {
    await readFile(localPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    await atomicWrite(localPath, data);
  }
  return { src, width: info.width, height: info.height };
}

async function materialize(store: Store, remote: RemoteListing, previous?: StoreListing): Promise<StoreListing> {
  const slug = importedSlug(store, remote.id);
  const [icon, screenshots] = await Promise.all([
    downloadAsset(remote.icon, store, slug, "icon", 512),
    remote.screenshots.length
      ? Promise.all(remote.screenshots.map(async (url, index) => ({
          ...await downloadAsset(url, store, slug, "screen", 1080),
          alt: {
            en: `${remote.name.en} ${store === "googlePlay" ? "Android" : "iOS"} screenshot ${index + 1}`,
            tr: `${remote.name.tr} ${store === "googlePlay" ? "Android" : "iOS"} ekran görüntüsü ${index + 1}`,
          },
        })))
      : previous?.screenshots ?? [],
  ]);
  return { ...remote, icon, screenshots: screenshots.filter((shot, index, all) => all.findIndex(({ src }) => src === shot.src) === index) };
}

async function syncStore(store: Store, cache: StoreCache[Store]) {
  const adapter = adapters[store];
  const ids = await adapter.discover();
  console.log(`${store}: discovered ${ids.length} listing(s)`);
  let failures = 0;
  for (const id of ids) {
    try {
      cache[id] = await materialize(store, await adapter.read(id), cache[id]);
      console.log(`  ${id}: ${cache[id].name.tr}, ${cache[id].screenshots.length} screenshot(s)`);
    } catch (error) {
      failures++;
      console.error(`  ${id}: ${cache[id] ? "kept cached listing" : "skipped new listing"}.`, error);
    }
  }
  return failures;
}

async function main() {
  // A workspace lock keeps parallel invocations from losing updates.
  const lock = `${cacheFile}.lock`;
  await mkdir(lock);
  try {
    const cache: StoreCache = JSON.parse(await readFile(cacheFile, "utf8"));
    const outcomes = await Promise.allSettled(stores.map((store) => syncStore(store, cache[store])));
    let failures = 0;
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.status === "fulfilled") failures += outcome.value;
      else {
        failures++;
        console.error(`${stores[index]}: discovery failed; kept cached listings.`, outcome.reason);
      }
    }
    const sorted = Object.fromEntries(stores.map((store) => [store, Object.fromEntries(Object.entries(cache[store]).sort(([a], [b]) => a.localeCompare(b)))]));
    const updated = JSON.stringify(sorted, null, 2) + "\n";
    if (updated !== await readFile(cacheFile, "utf8")) await atomicWrite(cacheFile, updated);
    if (failures) process.exitCode = 1;
  } finally {
    await rm(lock, { recursive: true });
  }
}

main().catch((error: unknown) => {
  console.error("Store sync stopped. Existing cache was preserved.", error);
  process.exitCode = 1;
});
