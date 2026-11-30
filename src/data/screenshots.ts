import type { ProductScreenshot } from "../types/product";

const dimensions = {
  yonababy: [[400, 756], [345, 756], [372, 756]],
  "namaz-vakti": [[540, 960], [540, 960], [540, 960]],
  rotawide: [[622, 698], [622, 698], [622, 698]],
  "jungle-gem": [[541, 960], [540, 960], [540, 960]],
  "modern-2048": [[540, 960], [540, 960], [540, 960]],
} as const;

export function screenshots(slug: keyof typeof dimensions, name: string): ProductScreenshot[] {
  return dimensions[slug].map(([width, height], index) => ({
    src: `/products/${slug}/screen-${index + 1}.png`,
    alt: { en: `${name} screenshot ${index + 1}`, tr: `${name} ekran görüntüsü ${index + 1}` },
    width,
    height,
  }));
}
