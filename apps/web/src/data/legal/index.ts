import { publication } from "../publication";
import { publishedProducts } from "../products";
import jungle from "./jungle-gem/v1";
import modern from "./modern-2048/v1";
import namaz from "./namaz-vakti/v1";
import rota from "./rotawide/v1";
import yona from "./yonababy/v1";
import type { LegalKind, ProductLegal } from "./types";

export const seedLegal: Readonly<Record<string, readonly ProductLegal[]>> = {
  "jungle-gem": [jungle], "modern-2048": [modern], "namaz-vakti": [namaz],
  rotawide: [rota], yonababy: [yona],
};

export const legalProducts = publishedProducts.filter(({ slug }) => publication ? Boolean(publication.legal[slug]) : Boolean(seedLegal[slug]?.length));

export function getLegalDocument(slug: string, kind: LegalKind) {
  if (!legalProducts.some((product) => product.slug === slug)) return undefined;
  return publication ? publication.legal[slug]?.[kind] : seedLegal[slug]?.at(-1)?.[kind];
}
