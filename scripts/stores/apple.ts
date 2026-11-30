import { load } from "cheerio";
import { object, request, requiredText, strings, type RemoteListing } from "./shared";

const artistId = 6821360796;
const developer = "https://apps.apple.com/tr/developer/murat-balci/id6821360796";

async function lookup(id: string | number, country: string, entity = "") {
  const query = new URLSearchParams({ id: String(id), country });
  if (entity) query.set("entity", entity);
  const response = await request(`https://itunes.apple.com/lookup?${query}`);
  const json = object(await response.json());
  if (!Array.isArray(json.results)) throw new Error("Invalid Apple Lookup response");
  return json.results.map(object);
}

function matches(item: Record<string, unknown>, id?: string) {
  return item.wrapperType === "software" && item.artistId === artistId &&
    typeof item.trackId === "number" && (!id || String(item.trackId) === id);
}

async function developerPageIds() {
  const $ = load(await (await request(developer)).text());
  const ids = $('a[href^="https://apps.apple.com/tr/app/"]').map((_, link) =>
    $(link).attr("href")?.match(/\/id(\d+)(?:[?#]|$)/)?.[1] ?? null).get();
  if (!ids.length) throw new Error("Apple developer page returned no recognizable app links");
  return ids;
}

export async function discoverApple() {
  const [page, api] = await Promise.allSettled([
    developerPageIds(),
    lookup(artistId, "tr", "software").then((items) => items.filter((item) => matches(item)).map((item) => String(item.trackId))),
  ]);
  const ids = new Set([...(page.status === "fulfilled" ? page.value : []), ...(api.status === "fulfilled" ? api.value : [])]);
  if (!ids.size) throw new Error("Neither Apple developer discovery source returned verified apps", {
    cause: new AggregateError([page, api].filter((result) => result.status === "rejected").map((result) => result.reason)),
  });
  return [...ids];
}

export async function readApple(id: string): Promise<RemoteListing> {
  const [turkish, english] = await Promise.all([
    lookup(id, "tr"),
    lookup(id, "us"),
  ]);
  const tr = turkish.find((item) => matches(item, id));
  if (!tr) throw new Error(`Apple Lookup did not confirm app ${id} for developer ${artistId}`);
  const en = english.find((item) => matches(item, id)) ?? tr;
  const url = new URL(requiredText(tr.trackViewUrl, "App Store listing URL"));
  if (url.origin !== "https://apps.apple.com" || !/^\/tr\/app\//.test(url.pathname) || !url.pathname.endsWith(`/id${id}`)) {
    throw new Error(`Unexpected App Store listing URL for ${id}`);
  }

  return {
    id, url: url.href, category: strings(tr.genreIds).includes("6014") ? "games" : "apps",
    name: { en: requiredText(en.trackName, "App Store name"), tr: requiredText(tr.trackName, "App Store name") },
    description: { en: requiredText(en.description, "App Store description"), tr: requiredText(tr.description, "App Store description") },
    icon: requiredText(tr.artworkUrl512 || tr.artworkUrl100, "App Store icon"),
    screenshots: [...new Set([...strings(tr.screenshotUrls), ...strings(tr.ipadScreenshotUrls)])].slice(0, 4),
  };
}
