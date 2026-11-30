import { load } from "cheerio";
import type { Locale } from "../../src/types/product";
import { object, request, requiredText, schema, type RemoteListing } from "./shared";

const origin = "https://play.google.com";
const developer = "MZG Labs";

export async function discoverGooglePlay() {
  const page = await request(`${origin}/store/apps/developer?id=MZG+Labs&hl=tr`);
  const $ = load(await page.text());
  const ids = new Set<string>();
  $('a[href^="/store/apps/details"]').each((_, link) => {
    const id = new URL($(link).attr("href") ?? "", origin).searchParams.get("id");
    if (id && /^[a-z0-9_]+(?:\.[a-z0-9_]+)+$/i.test(id)) ids.add(id);
  });
  if (!ids.size) throw new Error("Google Play developer page returned no recognizable app links");
  return [...ids];
}

async function listing(id: string, locale: Locale) {
  const page = await request(`${origin}/store/apps/details?id=${encodeURIComponent(id)}&hl=${locale}&gl=TR`);
  const $ = load(await page.text());
  const app = schema($, "SoftwareApplication");
  const canonical = new URL(requiredText($('link[rel="canonical"]').attr("href"), "Google Play canonical URL"));
  if (canonical.origin !== origin || canonical.pathname !== "/store/apps/details" ||
      canonical.searchParams.get("id") !== id || object(app.author).name !== developer) {
    throw new Error(`Google Play identity mismatch for ${id}`);
  }

  const description = $('[data-g-id="description"]').first();
  description.find("br").replaceWith("\n");
  const shots = $('img[alt="Screenshot image"], [data-screenshot-index] img').map((_, image) => $(image).attr("src") || null).get();
  // Screenshot buttons expose these same images on translated listings.
  const fallback = $('button[data-screenshot-index] img, button[jsaction*="screenshot"] img')
    .map((_, image) => $(image).attr("src") || null).get();
  return {
    name: requiredText(app.name, "Google Play name"),
    description: requiredText(description.text() || app.description, "Google Play description"),
    category: requiredText(app.applicationCategory, "Google Play category"),
    icon: requiredText(app.image, "Google Play icon"),
    screenshots: [...new Set([...shots, ...fallback].map((url) => url.replace(/=w\d+-h\d+.*$/, "=w840-h1200")))],
    url: `${canonical.origin}${canonical.pathname}?id=${encodeURIComponent(id)}`,
  };
}

export async function readGooglePlay(id: string): Promise<RemoteListing> {
  const [en, tr] = await Promise.all([listing(id, "en"), listing(id, "tr")]);
  return {
    id, name: { en: en.name, tr: tr.name }, description: { en: en.description, tr: tr.description },
    category: en.category.startsWith("GAME") ? "games" : "apps", url: en.url,
    icon: tr.icon, screenshots: (tr.screenshots.length ? tr.screenshots : en.screenshots).slice(0, 4),
  };
}
