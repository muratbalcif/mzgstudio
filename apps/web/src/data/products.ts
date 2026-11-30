import { snapshotProducts } from "./publication";
import { withStoreMetadata } from "./store-catalog";
import type { Category, Product } from "../types/product";
import { screenshots } from "./screenshots";

const support = "mailto:muratbalci269@gmail.com";

const catalog: readonly Product[] = [
  {
    slug: "yonababy", name: "YonaBaby", category: "apps", theme: "rose", icon: "baby",
    description: { en: "Follow your pregnancy journey, week by week.", tr: "Hamilelik yolculuğunuzu hafta hafta takip edin." },
    features: {
      en: ["Week-by-week pregnancy and baby development tracking", "Daily guidance and spiritual reflection", "A personal journal for memories"],
      tr: ["Hafta hafta gebelik ve bebek gelişimi takibi", "Günlük rehber ve manevi içerikler", "Anılar için kişisel günlük"],
    },
    screenshots: screenshots("yonababy", "YonaBaby"), platforms: ["android"], status: "published",
    storeLinks: { googlePlay: "https://play.google.com/store/apps/details?id=com.yonababy.app" },
    website: "https://yonababy.com/", support, featured: true, order: 10,
  },
  {
    slug: "namaz-vakti", name: "Namaz Vakti", category: "apps", theme: "mint", icon: "moon",
    description: { en: "Prayer times and a Qibla compass for your daily routine.", tr: "Günlük ibadetleriniz için namaz vakitleri ve kıble pusulası." },
    features: {
      en: ["Daily prayer times", "Call to prayer notifications", "Qibla compass", "Access to the Quran"],
      tr: ["Günlük namaz vakitleri", "Ezan bildirimleri", "Kıble pusulası", "Kur’an-ı Kerim’e erişim"],
    },
    screenshots: screenshots("namaz-vakti", "Namaz Vakti"), platforms: ["android", "ios"], status: "published",
    storeLinks: {
      googlePlay: "https://play.google.com/store/apps/details?id=com.murat.iftarvakti",
      appStore: "https://apps.apple.com/tr/app/namaz-vakti-ezan-ve-kuran/id6827946788",
    },
    support, featured: true, order: 20,
  },
  {
    slug: "rotawide", name: "RotaWide", category: "apps", theme: "blue", icon: "route",
    description: { en: "Discover places and turn them into your next itinerary.", tr: "Yeni yerler keşfedin ve bir sonraki gezi rotanızı oluşturun." },
    features: {
      en: ["Explore destinations and community routes", "Plan day trips or multi-day itineraries", "Add routes to your device calendar"],
      tr: ["Yeni yerleri ve topluluk rotalarını keşfedin", "Günübirlik veya çok günlük geziler planlayın", "Rotaları cihazınızın takvimine ekleyin"],
    },
    screenshots: screenshots("rotawide", "RotaWide"), platforms: ["android"], status: "published",
    storeLinks: { googlePlay: "https://play.google.com/store/apps/details?id=com.rotawide.app" },
    website: "https://rotawide.com/", support, featured: false, order: 30,
  },
  {
    slug: "jungle-gem", name: "Jungle Gem", category: "games", theme: "mint", icon: "gem",
    description: { en: "Place jewel blocks and clear rows in a jungle-themed puzzle.", tr: "Orman temalı bu bulmacada mücevher bloklarını yerleştirin ve satırları temizleyin." },
    features: {
      en: ["Arrange colorful jewel blocks", "Clear completed rows"],
      tr: ["Renkli mücevher bloklarını yerleştirin", "Tamamlanan satırları temizleyin"],
    },
    screenshots: screenshots("jungle-gem", "Jungle Gem"), platforms: ["android"], status: "published",
    storeLinks: { googlePlay: "https://play.google.com/store/apps/details?id=com.mzgstudio.blockpuzzle" },
    support, featured: true, order: 40,
  },
  {
    slug: "modern-2048", name: "Modern 2048", category: "games", theme: "amber", icon: "grid",
    description: { en: "Merge matching numbered tiles to reach 2048.", tr: "Aynı sayılı karoları birleştirerek 2048’e ulaşın." },
    features: {
      en: ["Merge tiles to build larger numbers", "Compete on a global leaderboard"],
      tr: ["Daha büyük sayılara ulaşmak için karoları birleştirin", "Küresel sıralamada yarışın"],
    },
    screenshots: screenshots("modern-2048", "Modern 2048"), platforms: ["android"], status: "published",
    storeLinks: { googlePlay: "https://play.google.com/store/apps/details?id=com.modern2048.game" },
    support, featured: false, order: 50,
  },
  {
    slug: "reflex-rush", name: "Reflex Rush", category: "games", theme: "violet", icon: "zap",
    description: { en: "A fast-paced game that puts your reflexes to the test.", tr: "Reflekslerinizi sınayan hızlı tempolu bir oyun." },
    features: { en: [], tr: [] }, screenshots: [], platforms: [], status: "draft",
    storeLinks: {}, featured: false, order: 60,
  },
  {
    slug: "yonaclass", name: "YonaClass", category: "web", theme: "violet", icon: "school",
    description: { en: "A web platform for classroom organization.", tr: "Sınıf düzeni ve yönetimi için bir web platformu." },
    features: { en: [], tr: [] }, screenshots: [], platforms: ["web"], status: "draft",
    storeLinks: {}, featured: false, order: 70,
  },
  {
    slug: "nobeti-planla", name: "Nobeti Planla", category: "web", theme: "blue", icon: "calendar",
    description: { en: "A web platform for planning duty schedules.", tr: "Nöbet çizelgeleri hazırlamak için bir web platformu." },
    features: { en: [], tr: [] }, screenshots: [], platforms: ["web"], status: "draft",
    storeLinks: {}, featured: false, order: 80,
  },
];

export const seedCatalog = withStoreMetadata(catalog);
export const publishedProducts = (snapshotProducts() ?? seedCatalog).filter(({ status }) => status === "published").sort((first, second) => first.order - second.order);

export function getProducts(category: Category) {
  return publishedProducts.filter((product) => product.category === category);
}

export function getProduct(category: Category, slug: string) {
  return getProducts(category).find((product) => product.slug === slug);
}
