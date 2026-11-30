import type { Product } from "../types/product";
import type { Store, StoreCache, StoreListing } from "../types/store";
import storeCache from "./store-cache.json";
import { importedSlug } from "./store-identities";

const cache = storeCache as StoreCache;
const stores = ["googlePlay", "appStore"] satisfies Store[];

export function withStoreMetadata(manual: readonly Product[]): Product[] {
  const grouped = new Map<string, Partial<Record<Store, StoreListing>>>();
  for (const store of stores) {
    for (const listing of Object.values(cache[store])) {
      const slug = importedSlug(store, listing.id);
      grouped.set(slug, { ...grouped.get(slug), [store]: listing });
    }
  }

  function merge(product: Product, storeListings: Partial<Record<Store, StoreListing>>): Product {
    const listings = Object.values(storeListings);
    const screenshots = listings.flatMap((listing) => listing.screenshots);
    const storeLinks = { ...product.storeLinks };
    for (const store of stores) {
      const listing = storeListings[store];
      if (listing) storeLinks[store] = listing.url;
    }
    const platforms = new Set(product.platforms);
    if (storeLinks.googlePlay) platforms.add("android");
    if (storeLinks.appStore) platforms.add("ios");
    return {
      ...product, storeListings, storeLinks, platforms: [...platforms],
      screenshots: screenshots.length ? screenshots : product.screenshots,
    };
  }

  const products = manual.map((product) => {
    const listings = grouped.get(product.slug);
    grouped.delete(product.slug);
    return listings && product.category !== "web" ? merge(product, listings) : product;
  });

  for (const [slug, listings] of grouped) {
    const listing = listings.googlePlay ?? listings.appStore;
    if (!listing) continue;
    products.push(merge({
      slug, name: listing.name.en, category: listing.category, description: listing.description,
      features: { en: [], tr: [] }, icon: listing.category === "games" ? "grid" : "route",
      screenshots: [], platforms: [], status: "published", storeLinks: {},
      featured: false, order: 1000, theme: "violet",
    }, listings));
  }
  return products;
}
