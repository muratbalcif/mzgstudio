import { useQuery } from "@tanstack/react-query";
import type { Operation } from "@mzg/shared/reflex-rush";
import { call, text, type Data } from "./client";
import { LoadError, Skeleton } from "./kit";
import { operation, type Localize } from "./operation";

export type ManagementProps = { t: Localize; allowed: (op: Operation) => boolean; permissions: string[] };

export function useResource(path: string, enabled = true, scope?: unknown) {
  return useQuery({queryKey: ["rr", path, scope], queryFn: () => call(path), enabled});
}

export function QueryState({ query, t, title }: { query: ReturnType<typeof useResource>; t: Localize; title?: string }) {
  if (query.isPending) return <div role="status" aria-label={t("loading")}><Skeleton/></div>;
  if (query.error) return <LoadError error={query.error} title={title ?? "loadFailed"} onRetry={() => void query.refetch()} t={t}/>;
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
