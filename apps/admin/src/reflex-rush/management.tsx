import { useQuery } from "@tanstack/react-query";
import { Button } from "@mzg/ui";
import type { Operation } from "@mzg/shared/reflex-rush";
import { call, text, type Data } from "./client";
import { errorText, operation, type Localize } from "./operation";

export type ManagementProps = { t: Localize; allowed: (op: Operation) => boolean; permissions: string[] };

export function useResource(path: string, enabled = true, scope?: unknown) {
  return useQuery({queryKey: ["rr", path, scope], queryFn: () => call(path), enabled});
}

export function QueryState({ query, t }: { query: ReturnType<typeof useResource>; t: Localize }) {
  if (query.isPending) return <p role="status">{t("loading")}</p>;
  if (query.error) return <p role="alert">{errorText(query.error, t)} <Button onClick={() => void query.refetch()}>{t("retry")}</Button></p>;
  return null;
}

export function canRead(props: ManagementProps, path: string) {
  return props.allowed(operation(path));
}

export function Metrics({ rows, t }: { rows: {label: string; value: unknown; status?: string}[]; t: Localize }) {
  return <div className="rr-metrics">{rows.map(({label, value, status}) => {
    const available = typeof value === "number" || typeof value === "string" && value !== "";
    return <div key={label}><small>{t(label)}</small>
      <strong>{available ? text(value) : "—"}</strong>
      <span className="rr-metric-state">{t(status ?? (available ? "measured" : "unavailable"))}</span>
    </div>;
  })}</div>;
}

export function CountChart({ rows, label, t }: { rows: Data[]; label: string; t: Localize }) {
  if (!rows.length) return <p className="empty">{t("noResults")}</p>;
  const max = Math.max(1, ...rows.map(row => Number(row.count) || 0));
  return <ul className="rr-count-chart" aria-label={t(label)}>{rows.map((row, index) => <li key={index}>
    <span>{t(text(row.label))}</span>
    <meter value={Number(row.count) || 0} max={max} aria-label={t(text(row.label))}/>
    <strong>{text(row.count)}</strong>
  </li>)}</ul>;
}
