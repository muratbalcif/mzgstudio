export const categories = ["apps", "games", "web"] as const;
export const productStatuses = ["DRAFT", "DEVELOPMENT", "COMING_SOON", "PUBLISHED", "ARCHIVED"] as const;
export const roles = ["OWNER", "ADMIN", "EDITOR", "VIEWER"] as const;
export type Role = (typeof roles)[number];
export const legalKinds = ["privacy", "terms", "support", "account-deletion", "cookies", "faq"] as const;
export const localeCodes = ["en", "tr"] as const;
export const domains = { web: "https://mzgstudio.com", admin: "https://admin.mzgstudio.com", api: "https://api.mzgstudio.com" };
export function canWrite(role: Role) { return role !== "VIEWER"; }
export function canOperate(role: Role) { return role === "OWNER" || role === "ADMIN"; }
