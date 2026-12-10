import { readFileSync, writeFileSync } from "node:fs";

if (!process.argv[2]) throw new Error("Pass the OneSecond OS43_ADMIN_OPENAPI.json path");
const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
const operations = Object.entries(spec.paths).flatMap(([path, methods]) =>
  Object.entries(methods).map(([method, operation]) => {
    const body = operation.requestBody?.content?.["application/json"]?.schema?.$ref?.split("/").at(-1);
    if (!path.startsWith("/api/v1/admin/") || !["get", "post", "patch"].includes(method) ||
        !operation["x-permission"] || !operation["x-roles"]?.length) {
      throw new Error(`Unexpected operation: ${method} ${path}`);
    }
    return {
      path: path.slice("/api/v1/admin".length),
      method: method.toUpperCase(),
      permission: operation["x-permission"],
      roles: operation["x-roles"],
      query: Object.fromEntries(operation.parameters.filter(p => p.in === "query").map(p => [
        p.name, { ...p.schema, ...(p.required && { required: true }) },
      ])),
      ...(body && { body }),
    };
  }),
);
if (operations.length !== 104) throw new Error("Review allowlist changes before regenerating");

const schemas = Object.fromEntries(Object.entries(spec.components.schemas).map(([name, schema]) => [
  name, Object.fromEntries(Object.entries(schema.properties ?? {}).map(([key, value]) => [
    key, { ...value, ...(schema.required?.includes(key) && { required: true }) },
  ])),
]));
const out = new URL("../packages/shared/src/reflex-rush-contract.ts", import.meta.url);
writeFileSync(out, `// Generated from OneSecond OS43_ADMIN_OPENAPI.json. Run scripts/generate-reflex-rush-contract.mjs.
export type Field = {
  type?: string; description?: string; default?: unknown; enum?: readonly string[]; required?: boolean; pattern?: string;
  minimum?: number; maximum?: number; minLength?: number; maxLength?: number; $ref?: string; format?: string; items?: Field; maxItems?: number;
};
export type Operation = {
  path: string; method: "GET" | "POST" | "PATCH"; permission: string; roles: readonly string[];
  query: Record<string, Field>; body?: string;
};
export const operations: readonly Operation[] = [
${operations.map(value => "  " + JSON.stringify(value)).join(",\n")}
];
export const schemas: Record<string, Record<string, Field>> = {
${Object.entries(schemas).map(([key, value]) => "  " + JSON.stringify(key) + ": " + JSON.stringify(value)).join(",\n")}
};
`);
