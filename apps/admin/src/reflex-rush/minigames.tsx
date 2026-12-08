import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@mzg/ui";
import type { Operation } from "@mzg/shared/reflex-rush";
import { call, record, records, text, type Data } from "./client";
import { DataTable, Display, ReadOperation, errorText, operation, type Localize } from "./operation";

const ranges = [1, 7, 30, 90];
const number = (value: unknown) => typeof value === "number" ? value.toLocaleString() : text(value) || "—";
// Metric values arrive either raw or as {status, value}; only measured/estimated ones are shown as numbers.
const measured = (value: unknown) => {
  const item = record(value);
  return Object.hasOwn(item, "status") ? (item.status === "unavailable" ? undefined : item.value) : value;
};

// shortcut: the API has no catalog endpoint; games are read from the live mini-game config. Pin the key once the config schema is published.
function games(config: unknown): Data[] {
  const latest = record(records(record(config).items)[0] ?? config);
  const values = record(latest.values ?? latest.config ?? latest.payload ?? latest);
  const source = values.games ?? values.minigames ?? values.catalog;
  if (Array.isArray(source)) return records(source);
  return Object.entries(record(source)).map(([id, item]) => ({ id, ...record(item) }));
}

function Catalog({ t }: { t: Localize }) {
  const config = useQuery({queryKey: ["rr", "/config/minigames"], queryFn: () => call("/config/minigames")});
  const [open, setOpen] = useState<Data>();
  if (config.error) return <p role="alert">{errorText(config.error, t)}</p>;
  if (config.isPending) return <div className="rr-skeleton" aria-hidden="true"/>;
  const rows = games(config.data);
  if (!rows.length) return <p className="empty">{t("noCatalog")}</p>;
  if (open) return <section className="rr-card"><Button onClick={() => setOpen(undefined)}>{t("back")}</Button>
    <h3>{t(text(open.id ?? open.key))}</h3><Display value={open} t={t}/></section>;
  return <div className="table-scroll"><table className="rr-wide"><thead><tr>
    {["game", "category", "difficulty", "enabled", "details"].map(key => <th key={key} scope="col">{t(key)}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => {
      const enabled = row.enabled ?? row.active;
      return <tr key={text(row.id ?? row.key) || index}>
        <td>{t(text(row.name ?? row.id ?? row.key))}</td><td>{row.category ? t(text(row.category)) : "—"}</td>
        <td>{number(row.difficulty)}</td>
        <td>{typeof enabled === "boolean" ? <span className={"rr-badge rr-status-" + (enabled ? "active" : "suspended")}>{t(String(enabled))}</span> : "—"}</td>
        <td><Button onClick={() => setOpen(row)}>{t("open")}</Button></td></tr>;
    })}</tbody></table></div>;
}

function Performance({ t }: { t: Localize }) {
  const [days, setDays] = useState(7);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [to] = useState(() => new Date().toISOString());
  const from = new Date(Date.parse(to) - days * 86_400_000).toISOString();
  const metrics = useQuery({queryKey: ["rr", "/minigames/metrics", days],
    queryFn: () => call(`/minigames/metrics?from=${from}&to=${to}&tz=Europe/Istanbul`)});
  const data = record(metrics.data);
  const items = records(data.items);
  const categories = [...new Set(items.map(item => text(item.category)).filter(Boolean))];
  const shown = items.filter(item => (!category || item.category === category) &&
    (!search || JSON.stringify([item.game, item.name, item.id, item.key]).toLowerCase().includes(search.toLowerCase())));
  const kpis = Object.entries(data).map(([key, value]) => [key, measured(value)] as const)
    .filter(([, value]) => typeof value === "number");
  const unavailable = [...(Array.isArray(data.unavailable) ? data.unavailable.map(text) : []),
    ...Object.entries(data).filter(([, value]) => record(value).status === "unavailable").map(([key]) => key)];
  return <>
    <div className="rr-filter-row">
      <input type="search" aria-label={t("search")} placeholder={t("searchGame")} value={search} onChange={event => setSearch(event.target.value)}/>
      <select aria-label={t("category")} value={category} onChange={event => setCategory(event.target.value)} disabled={!categories.length}>
        <option value="">{t("allCategories")}</option>{categories.map(value => <option key={value} value={value}>{t(value)}</option>)}</select>
      <select aria-label={t("range")} value={days} onChange={event => setDays(Number(event.target.value))}>
        {ranges.map(value => <option key={value} value={value}>{t("lastDays").replace("{n}", String(value))}</option>)}</select>
      <Button aria-label={t("retry")} onClick={() => void metrics.refetch()}>↻</Button>
    </div>
    {metrics.error ? <p role="alert">{errorText(metrics.error, t)}</p> : metrics.isPending ? <div className="rr-skeleton" aria-hidden="true"/> : <>
      <div className="rr-summary">
        {data.source !== undefined && <div><span>{t("source")}</span><strong className="rr-small">{text(data.source)}</strong></div>}
        {data.status !== undefined && <div><span>{t("status")}</span><strong><span className="rr-badge rr-status-active">{t(text(data.status))}</span></strong></div>}
        {kpis.map(([key, value]) => <div key={key}><span>{t(key)}</span><strong>{number(value)}</strong></div>)}
      </div>
      {items.length > 0 && <DataTable items={shown} t={t}/>}
      {unavailable.length > 0 && <details className="rr-card"><summary>{t("unavailableMetrics")} ({unavailable.length})</summary>
        <p className="rr-chips">{unavailable.map(key => <span key={key} className="rr-badge">{t(key)}</span>)}</p></details>}
    </>}
  </>;
}

export function MiniGames({ t, allowed, configuration, initialTab }: { t: Localize; allowed: (op: Operation) => boolean; configuration: ReactNode; initialTab?: string }) {
  const tabs = [["catalog", "/config/{domain}"], ["performance", "/minigames/metrics"], ["configuration", "/config/{domain}"],
    ["versionHistory", "/config/{domain}"]].filter(([, path]) => allowed(operation(path)));
  const [tab, setTab] = useState(tabs.some(([key]) => key === initialTab) ? initialTab! : tabs[0]?.[0] ?? "");
  return <div className="rr-overview">
    <section className="rr-card rr-sync" aria-label={t("clientSync")}>
      <strong>{t("clientSync")}</strong><span className="rr-badge rr-status-finalizing">{t("notSupported")}</span>
      <p className="rr-note">{t("gamesWarning")}</p>
    </section>
    {!tabs.length ? <p>{t("noAccess")}</p> : <>
      <nav className="toolbar rr-tabs" aria-label={t("minigames")}>{tabs.map(([key]) =>
        <Button key={key} aria-pressed={key === tab} onClick={() => setTab(key)}>{t(key)}</Button>)}</nav>
      {tab === "catalog" && <Catalog t={t}/>}
      {tab === "performance" && <Performance t={t}/>}
      {tab === "configuration" && configuration}
      {tab === "versionHistory" && <ReadOperation op={operation("/config/{domain}")} params={{domain: "minigames"}} t={t}/>}
    </>}
  </div>;
}
