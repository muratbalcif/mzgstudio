# MZG Studio B2B Consulting Revamp

## Goal
Position MZG Studio as both:
- An independent digital product studio (existing catalog remains intact).
- A client-services partner for mobile engineering and technology consulting.

## Existing architecture
- Next.js 16 / React 19 / next-intl.
- Localized routes: English and Turkish.
- Existing dark/light theme.
- Existing product catalog and CMS publication snapshot.
- Existing Cloudflare Turnstile-protected contact form backed by the API.
- Turborepo workspace with separate web, admin and API apps.

## Scope and constraints
- Only change public website files under apps/web/src.
- Keep apps/admin and apps/api unchanged.
- Keep the existing product catalog and product routes.
- Preserve localization and theme support.
- Do not fabricate clients, testimonials, employment claims, metrics or outcomes.
- Present Golden Global Bank, BMW Türkiye and MOOV by Garenta only as Murat Balcı's professional project experience, subject to permission and confidentiality restrictions; do not imply direct MZG Studio contracts.
- Reuse the existing contact API and Turnstile flow; do not simulate successful form submission.

## Proposed homepage content
Hero (EN):
"Mobile products. Built with engineering precision."
"From new mobile applications to modernization and engineering support, MZG Studio helps businesses turn product goals into reliable software."

Hero (TR):
"Mobil ürünler. Sağlam mühendislikle."
"Yeni mobil uygulamalardan modernizasyona ve teknik ekip desteğine kadar, işletmelerin ürün hedeflerini güvenilir yazılımlara dönüştürmesine yardımcı oluyoruz."

Primary CTA: Start a project / Proje başlat
Secondary CTA: Explore our products / Ürünlerimizi keşfet

## Services
1. Mobile Application Development — native Android and cross-platform mobile delivery.
2. Mobile Modernization — architecture, performance, stability and upgrades.
3. Backend & API Integration — APIs and integrations supporting mobile products.
4. Technical Consulting & Engineering Support — architecture reviews and project-based senior support.

## Homepage structure
1. Hero with two distinct user journeys.
2. Client Services overview.
3. Existing product categories and catalog.
4. Studio / founder section.
5. Professional engineering experience section (only verified, permission-cleared claims).
6. Contact / project inquiry section.
7. Existing legal footer and developer links.

## Contact form
Retain the current contact API and Turnstile protection. Extend fields only after confirming API validation/schema:
- Company (optional)
- Project type
- Estimated budget (optional)
Do not deploy extra fields until API accepts them.

## Implementation sequence
- MZG-01: localized content / positioning.
- MZG-02: home layout and business/product split.
- MZG-03: services cards and founder/experience section.
- MZG-04: contact form enhancement after API contract verification.
- MZG-05: SEO, accessibility, responsive, dark/light, lint/typecheck/build/SEO tests.

## Acceptance criteria
- Existing product category and detail routes still work.
- /en and /tr are complete and accurate.
- Dark and light themes render correctly.
- No unverified client relationship or testimonial is published.
- Contact submission still reaches the existing backend and Turnstile remains enforced.
- Web lint, typecheck, build and SEO tests pass.
