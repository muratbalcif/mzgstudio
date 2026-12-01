# Architecture

- `apps/web` prerenders the Next.js public site from a publication snapshot. When no CMS build configuration exists, the checked-in catalog and legal documents provide the local and migration baseline.
- `apps/admin` serves a static React dashboard. TanStack Query loads protected live data; React Hook Form and shared Zod schemas check editor input.
- `apps/api` is the Hono Worker. Cloudflare Access verifies the browser identity at the edge; the Worker independently verifies the assertion and checks D1 roles.
- `packages/database` contains D1 migrations and Drizzle schemas. D1 is the editorial database. R2 holds private originals and KV caches only successful publication snapshots.
- `packages/shared`, `packages/validation`, and `packages/ui` contain domain constants, input schemas, and UI primitives.

Publishing freezes selected editorial rows in D1, posts to a Workers Builds deploy hook, and verifies the deployed marker before switching the public API pointer. The build-only endpoint and R2 downloads require a separate secret. Changes that stay in draft have no effect on the export.
