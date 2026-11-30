# MZG Studio

A bilingual portfolio for MZG Studio, built with Next.js App Router, TypeScript, Tailwind CSS, Framer Motion, and Lucide. The site uses pre-rendered pages and needs no backend or database.

## Local development

Use Node.js 22 and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. The root redirects to English at `/en`. The language switcher links to Turkish at `/tr`.

## Content and SEO

- Edit `src/data/products.ts` to manage the typed catalog. Set `status` to `published` when a product is ready for the public portfolio. Draft products stay out of listings, detail pages, related products, and the sitemap.
- Catalog routes are `/{locale}/apps`, `/{locale}/games`, and `/{locale}/web`. Product details append the slug. Unprefixed catalog paths redirect to English.
- Keep English and Turkish descriptions and feature lists in the catalog. Leave unverified store links and websites unset. The current screenshots are sourced from the official product listings and stored under `public/products/`; dimensions and localized alternative text are defined in `src/data/screenshots.ts`.
- Edit `src/lib/copy.ts` and `src/lib/catalog-copy.ts` for interface strings and studio copy.
- Copy `.env.example` to `.env.local` when you need overrides. Set `SITE_URL` to the production origin before building so the site generates absolute canonical URLs, language alternates, and sitemap entries. Without it the sitemap is empty and robots omits the sitemap declaration.
- The mail link defaults to the public support address from the store listings. Override it with `CONTACT_EMAIL` if the studio uses a different inbox. The footer uses the [Google Play developer profile](https://play.google.com/store/apps/developer?id=MZG+Labs) and [App Store developer profile](https://apps.apple.com/tr/developer/murat-balci/id6821360796) linked from the official product listings.

## Verification

```sh
npm run lint
npm run typecheck
npm run build
npm start
```

## Docker

Set `SITE_URL` in your shell to the public origin, then build and run the standalone server.

```sh
docker build --build-arg SITE_URL -t mzgstudio .
docker run --rm -p 3000:3000 mzgstudio
```

The optional contact and store settings in `.env.example` are also Docker build arguments. Rebuild after changing them so the pre-rendered pages reflect the new values.

## Brand and design system

The portfolio defaults to dark mode. The navbar theme switch saves the visitor’s choice in local storage and applies it before paint on subsequent visits. Inter and Space Grotesk are bundled locally, including Turkish characters.

Theme and component tokens live in `src/app/globals.css`. The shared button links, cards, badges, section headers, and brand mark live in `src/components/design.tsx`. Use `public/mzg-logo-dark.svg` on light backgrounds and `public/mzg-logo-light.svg` on dark backgrounds. The favicon uses the same mark on a violet tile.

## Store metadata

Run the sync from the project root with an up-to-date Node.js 22 release and internet access.

```sh
npm run sync:stores
```

The task discovers apps from the Google Play developer page and the Turkish App Store developer page. It also uses Apple's iTunes Lookup API to verify ownership and retrieve product metadata. Google Play metadata is read by a server-side adapter from the public listing. Storefront copy is used as supplied, so a listing without separate English copy can show its original description.

`src/data/store-identities.ts` maps exact store IDs to portfolio slugs. Add both IDs to the same entry to combine Android and iOS releases. Unmapped verified listings get a store-specific slug. Manual descriptions, release flags, and web projects stay in `src/data/products.ts`.

Commit the generated `src/data/store-cache.json` and the referenced files under `public/products/` together. The build reads the cache and needs no store access. A failed store or listing leaves its last good data in place, while successful entries are refreshed. The command exits nonzero after a partial failure. Cached listings are not automatically removed when absent from a discovery response. For a confirmed delisting, remove the cached listing and any matching manual store URL or platform entry, and update the product’s publication status as needed.

Product images come from the studio’s official listings. Detail pages use the unmodified localized [Apple download badge](https://developer.apple.com/app-store/marketing/guidelines/) and [Google Play download badge](https://play.google.com/intl/en_us/badges/) for the platforms with verified links.
