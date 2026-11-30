import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "cheerio";

const origin = process.env.SEO_TEST_URL || "http://localhost:3000";
const canonicalOrigin = process.env.SITE_URL || "https://mzgstudio.com";

async function page(path) {
  const response = await fetch(new URL(path, origin), { redirect: "manual" });
  assert.equal(response.status, 200, path);
  return load(await response.text());
}

function checkAlternates($, path) {
  const locale = path.split("/")[1];
  const suffix = path.slice(locale.length + 1);
  assert.equal($("html").attr("lang"), locale);
  assert.equal($('link[rel="canonical"]').attr("href"), canonicalOrigin + path);
  for (const key of ["en", "tr", "x-default"]) {
    const translated = key === "x-default" ? "en" : key;
    assert.equal($(`link[rel="alternate"][hreflang="${key}"]`).attr("href"), `${canonicalOrigin}/${translated}${suffix}`);
  }
}

test("published localized pages include canonical URLs and language alternates", async () => {
  for (const path of ["/en", "/tr", "/tr/apps", "/en/games/jungle-gem", "/tr/apps/namaz-vakti", "/en/legal", "/tr/legal/rotawide/account-deletion"]) {
    const $ = await page(path);
    checkAlternates($, path);
    assert.ok($("title").text());
    assert.ok($('meta[name="description"]').attr("content"));
  }
  const $ = await page("/tr/apps");
  assert.equal($("h1").first().text(), "Uygulamalar");
  if (process.env.GOOGLE_SITE_VERIFICATION) {
    assert.equal($('meta[name="google-site-verification"]').attr("content"), process.env.GOOGLE_SITE_VERIFICATION);
  }
});

test("product structured data and Open Graph image agree with the rendered route", async () => {
  const $ = await page("/en/apps/namaz-vakti");
  const schema = $('script[type="application/ld+json"]').map((_, element) => JSON.parse($(element).text())).get();
  assert.ok(schema.some((entry) => entry["@type"] === "Organization"));
  const product = schema.find((entry) => entry["@type"]?.includes("SoftwareApplication"));
  assert.equal(product.name, "Namaz Vakti");
  assert.equal(product.url, `${canonicalOrigin}/en/apps/namaz-vakti`);
  const breadcrumbs = schema.find((entry) => entry["@type"] === "BreadcrumbList");
  assert.equal(breadcrumbs.itemListElement.at(-1).item, product.url);
  const og = new URL($('meta[property="og:image"]').attr("content"));
  assert.equal(og.origin, canonicalOrigin);
  const image = await fetch(new URL(og.pathname, origin), { redirect: "manual" });
  assert.equal(image.status, 200);
  assert.match(image.headers.get("content-type"), /^image\/png/);
  const bytes = Buffer.from(await image.arrayBuffer());
  assert.equal(bytes.readUInt32BE(16), 1200);
  assert.equal(bytes.readUInt32BE(20), 630);
});

test("robots, sitemap, and verified app-ads are publicly available at the root", async () => {
  async function root(path) {
    const response = await fetch(new URL(path, origin), { redirect: "manual" });
    assert.equal(response.status, 200);
    return response;
  }
  assert.ok((await (await root("/robots.txt")).text()).includes(`Sitemap: ${canonicalOrigin}/sitemap.xml`));
  const sitemap = load(await (await root("/sitemap.xml")).text(), { xml: true });
  const urls = sitemap("loc").map((_, entry) => sitemap(entry).text()).get();
  assert.ok(urls.includes(`${canonicalOrigin}/tr/legal/yonababy/privacy`));
  assert.ok(urls.includes(`${canonicalOrigin}/en/apps/namaz-vakti`));
  assert.ok(!urls.some((url) => /reflex-rush|yonaclass|nobeti-planla/.test(url)));
  assert.ok(sitemap('xhtml\\:link[hreflang="tr"]').length);
  const ads = await root("/app-ads.txt");
  assert.match(ads.headers.get("content-type"), /^text\/plain/);
  assert.equal((await ads.text()).trim(), "google.com, pub-9057596586284356, DIRECT, f08c47fec0942fa0");
});

test("unavailable pages return a custom 404 and legal review material is labeled", async () => {
  for (const path of ["/missing-test-page", "/tr/games/reflex-rush", "/en/legal/unknown/privacy"]) {
    const response = await fetch(new URL(path, origin), { redirect: "manual" });
    assert.equal(response.status, 404, path);
    assert.match(await response.text(), /Page not found|Sayfa bulunamadı/);
  }
  const $ = await page("/tr/legal/yonababy/account-deletion");
  assert.match($(".legal-review").text(), /İnceleme gerekli/);
  assert.match($(".legal-dates").text(), /Doğrulanmadı/);
});
