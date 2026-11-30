# MZG Studio

A bilingual portfolio for MZG Studio, built with Next.js App Router, TypeScript, Tailwind CSS, Framer Motion, and Lucide. The build exports a static site to `out/` for Cloudflare Pages.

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
- Copy `.env.example` to `.env.local` when you need overrides. The default canonical origin is `https://mzgstudio.com`. Override `SITE_URL` before building if you need a different origin for canonicals, language alternates, and sitemap entries.
- The mail link defaults to the public support address from the store listings. Override it with `CONTACT_EMAIL` if the studio uses a different inbox. The footer uses the [Google Play developer profile](https://play.google.com/store/apps/developer?id=MZG+Labs) and [App Store developer profile](https://apps.apple.com/tr/developer/murat-balci/id6821360796) linked from the official product listings.

## Static build and preview

```sh
npm run lint
npm run typecheck
npm run build
npx wrangler pages dev out --port 3000
```

The preview serves the actual export with Cloudflare Pages routing, including the aliases in `public/_redirects`, response rules in `public/_headers`, and the custom `404.html`. In a second terminal, run `npm run test:seo` against the preview.

## Deploy to Cloudflare Pages from GitHub

1. In Cloudflare, open **Workers & Pages**, create a **Pages** application, and choose **Import an existing Git repository**. Authorize the GitHub integration for this repository and select it.
2. Select **Next.js (Static HTML Export)**. Use `main` as the production branch, `npm run build` as the build command, and `out` as the output directory. Use the repository root and set `NODE_VERSION=22` in the build environment.
3. Add optional settings from `.env.example` under the project’s environment variables. Configure production and preview environments separately if needed. The site builds from the committed store cache. To refresh it, run `npm run sync:stores` locally and commit the resulting metadata and assets before deploying.
4. Deploy and check the generated `*.pages.dev` URL. Test both languages, a product detail and a legal page, the three root files `/sitemap.xml`, `/robots.txt`, and `/app-ads.txt`, and an unknown URL that should return 404.

[Cloudflare’s static Next.js guide](https://developers.cloudflare.com/pages/framework-guides/nextjs/deploy-a-static-nextjs-site/) · [Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/)

### Connect mzgstudio.com

1. Add `mzgstudio.com` as a zone in the same Cloudflare account as the Pages project. Update the domain’s nameservers at the registrar to the ones assigned by Cloudflare.
2. In the Pages project, open **Custom domains**, select **Set up a custom domain**, and enter `mzgstudio.com`. Confirm the DNS record through the Pages flow and wait for HTTPS activation.
3. Verify the site over HTTPS. The default canonical origin is already `https://mzgstudio.com`. Run `SEO_TEST_URL=https://mzgstudio.com npm run test:seo` after the domain is live.

[Cloudflare’s custom domain instructions](https://developers.cloudflare.com/pages/configuration/custom-domains/)

The response rules revalidate locale pages and cache hashed Next.js assets for one year. Product media and root metadata files use shorter lifetimes. The CSP allows Next.js inline hydration and theme scripts and supports the optional consent-gated Google Analytics tag. [Cloudflare Pages headers](https://developers.cloudflare.com/pages/configuration/headers/)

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


## Legal center and SEO

The public legal index lives at `/{locale}/legal`, with versioned source-backed summaries under `/{locale}/legal/{slug}/{kind}`. The records in `src/data/legal/<slug>/v1.ts` keep the center update date separate from the source update date and the verified policy effective date. Product owners should review incomplete terms, data collection and SDK details, and account deletion before adopting these summaries as official policies. YonaBaby’s source is a draft and describes a request flow that leaves associated records in place.

The publisher entry in `public/app-ads.txt` was copied from [YonaBaby’s official app-ads.txt](https://yonababy.com/app-ads.txt). Serve it at the site root. Confirm the developer website in each store before relying on app-ads.txt discovery for that app.

`GOOGLE_SITE_VERIFICATION` is the verification token for the Search Console meta tag. `NEXT_PUBLIC_GA4_ID` enables the footer analytics controls for a GA4 ID. The Google tag loads only after a visitor chooses to allow analytics. Both are optional build-time variables.

Serve the static export locally, then run `npm run test:seo`. Set `SEO_TEST_URL` if the server is at an alternate origin. If you built with a custom `SITE_URL` or test verification token, supply the same values when running the tests.
