import { seller } from "@mzg/validation";

const entry = seller.pick({ domain: true, publisherId: true, relationship: true, certification: true });

export function formatAppAds(rows: Array<Record<string, unknown>>) {
  return rows.map((row) => [row.domain, row.publisher_id, row.relationship, row.certification].filter(Boolean).join(", ")).join("\n");
}

export function parseAppAds(content: string) {
  const entries: Array<ReturnType<typeof entry.parse>> = [];
  const issues: Array<{ line: number; reason: "INVALID_ENTRY" | "DUPLICATE_ENTRY" }> = [];
  const seen = new Set<string>();
  for (const [index, line] of content.split(/\r?\n/).entries()) {
    const text = line.split("#", 1)[0].trim();
    if (!text) continue;
    const fields = text.split(",").map((value) => value.trim());
    const [domain, publisherId, relationship, certification] = fields;
    const parsed = entry.safeParse({ domain, publisherId, relationship: relationship?.toUpperCase(), certification });
    if (!parsed.success || fields.length < 3 || fields.length > 4) {
      issues.push({ line: index + 1, reason: "INVALID_ENTRY" });
      continue;
    }
    const key = JSON.stringify([parsed.data.domain, parsed.data.publisherId]);
    if (seen.has(key)) {
      issues.push({ line: index + 1, reason: "DUPLICATE_ENTRY" });
      continue;
    }
    seen.add(key);
    entries.push(parsed.data);
  }
  return { entries, issues };
}
