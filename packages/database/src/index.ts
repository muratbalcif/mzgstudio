import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const adminUsers = sqliteTable("admin_users", {
  id: text("id").primaryKey(), email: text("email").notNull(), role: text("role").notNull(),
  active: integer("active", { mode: "boolean" }).notNull(), createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(),
});
export const products = sqliteTable("products", {
  id: text("id").primaryKey(), slug: text("slug").notNull(), name: text("name").notNull(), category: text("category").notNull(),
  status: text("status").notNull(), displayOrder: integer("display_order").notNull(), featured: integer("featured", { mode: "boolean" }).notNull(),
  payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>().notNull(), createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(), deletedAt: text("deleted_at"),
});
export const publicationJobs = sqliteTable("publication_jobs", {
  id: text("id").primaryKey(), status: text("status").notNull(), snapshot: text("snapshot", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  previousId: text("previous_id"), createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(), message: text("message"),
});
