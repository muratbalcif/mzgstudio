import type { Section } from "./labels";

const root = "#apps/reflex-rush";
export const reflexRushHref = (section: Section = "overview") => root + "/" + section;
export const isReflexRushHash = (hash: string) => hash === root || hash.startsWith(root + "/");
