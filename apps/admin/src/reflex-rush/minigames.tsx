import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Flag, Gamepad2, History, Link2Off, Play, RefreshCw, Settings, Target, TriangleAlert, Zap } from "lucide-react";
import { Button } from "@mzg/ui";
import type { Operation } from "@mzg/shared/reflex-rush";
import { call, record, records, text, type Data } from "./client";
import { Drawer, Kpi, KpiRow, LoadError, Skeleton, Status, Tabs } from "./kit";
import { DataTable, Display, istanbulInput, operation, type Localize } from "./operation";

const ranges = [1, 7, 30];
const percent = (value: unknown) => typeof value === "number" ? `${(value * 100).toFixed(1)}%` : null;
const when = (value: unknown) => value ? istanbulInput(value).replace("T", " ") : null;

// The Godot client has no display names for mini-games, so the key is title-cased unless a label exists.
const gameName = (id: string, t: Localize) => {
  const label = t(id);
  return label === id.replaceAll("_", " ") ? label.replace(/\b\w/g, letter => letter.toUpperCase()) : label;
};

type Game = { id: string; category: string; entry: Data; enabled: boolean; min: number; max: number };

/** Registered games from the backend catalog, merged with the published per-game overrides. */
function catalog(history: unknown): { games: Game[]; published?: Data; legacy: boolean } {
  const data = record(history);
  const published = records(data.items).find(row => row.status === "PUBLISHED");
  const overrides = record(record(published?.payload).games);
  const registered = records(data.catalog);
  // Backends before the catalog field only list overridden games; say so instead of inventing the rest.
  const source = registered.length ? registered : Object.keys(overrides).map((id): Data => ({ id }));
  const games = source.map(row => {
    const id = text(row.id);
    const entry = record(overrides[id]);
    return { id, category: text(row.category), entry, enabled: entry.enabled !== false && entry.weight !== 0,
      min: Number(entry.min_difficulty ?? 1), max: Number(entry.max_difficulty ?? 10) };
  });
  return { games, published, legacy: !registered.length };
}

function Difficulty({ min, max, t }: { min: number; max: number; t: Localize }) {
  const middle = (min + max) / 2;
  const level = middle <= 4 ? 1 : middle <= 7 ? 2 : 3;
  return <span className="rr-difficulty" title={`${min}–${max}`}>
    {[1, 2, 3].map(dot => <i key={dot} className={dot <= level ? "on" : ""} aria-hidden="true"/>)}
    {t(["easy", "medium", "hard"][level - 1])} <small>{min}–{max}</small></span>;
}

function useMetrics(days: number) {
  const [to] = useState(() => new Date().toISOString());
  const from = new Date(Date.parse(to) - days * 86_400_000).toISOString();
  return useQuery({queryKey: ["rr", "/minigames/metrics", days],
    queryFn: () => call(`/minigames/metrics?from=${from}&to=${to}&tz=Europe/Istanbul`)});
}

/** Totals over verified competitive rounds; null when nothing could be measured. */
function totals(metrics: unknown) {
  const data = record(metrics);
  const items = records(data.items);
  const weighted = (key: string) => {
    const rows = items.filter(row => typeof row[key] === "number");
    const weight = rows.reduce((sum, row) => sum + Number(row.times_played), 0);
    return weight ? rows.reduce((sum, row) => sum + Number(row[key]) * Number(row.times_played), 0) / weight : null;
  };
  const reaction = weighted("average_reaction_ms");
  return { items, plays: metrics === undefined ? null : items.reduce((sum, row) => sum + Number(row.times_played ?? 0), 0),
    success: percent(weighted("correct_rate")), reaction: reaction === null ? null : `${Math.round(reaction)} ms`,
    abandoned: typeof data.abandoned_runs === "number" ? data.abandoned_runs : null,
    unavailable: Array.isArray(data.unavailable) ? data.unavailable.map(text) : [] };
}

function Filters({ search, setSearch, category, setCategory, categories, days, setDays, onRefresh, t }: {
  search: string; setSearch: (v: string) => void; category?: string; setCategory?: (v: string) => void; categories?: string[];
  days: number; setDays: (v: number) => void; onRefresh: () => void; t: Localize;
}) {
  return <div className="rr-filter-row">
    <input type="search" aria-label={t("search")} placeholder={t("searchGame")} value={search} onChange={event => setSearch(event.target.value)}/>
    {setCategory && <select aria-label={t("category")} value={category} onChange={event => setCategory(event.target.value)}>
      <option value="">{t("allCategories")}</option>{categories?.map(value => <option key={value} value={value}>{t(value)}</option>)}</select>}
    <select aria-label={t("range")} value={days} onChange={event => setDays(Number(event.target.value))}>
      {ranges.map(value => <option key={value} value={value}>{t("lastDays").replace("{n}", String(value))}</option>)}</select>
    <Button aria-label={t("refresh")} onClick={onRefresh}><RefreshCw size={16} aria-hidden="true"/></Button>
  </div>;
}

const matches = (id: string, search: string, t: Localize) => !search || (id + " " + t(id)).toLowerCase().includes(search.toLowerCase());
const useHistory = (enabled: boolean) =>
  useQuery({queryKey: ["rr", "/config/minigames"], queryFn: () => call("/config/minigames"), enabled});
type History = ReturnType<typeof useHistory>;

function Catalog({ t, history, onConfigure }: { t: Localize; history: History; onConfigure?: () => void }) {
  const [days, setDays] = useState(7);
  const metrics = useMetrics(days);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [open, setOpen] = useState<Game>();
  const sum = totals(metrics.data);
  if (history.error) return <LoadError error={history.error} title="catalogUnavailable" onRetry={() => void history.refetch()} t={t}/>;
  if (history.isPending) return <Skeleton rows={5}/>;
  const { games, published, legacy } = catalog(history.data);
  const categories = [...new Set(games.map(game => game.category).filter(Boolean))].sort();
  const shown = games.filter(game => (!category || game.category === category) && matches(game.id, search, t));
  const measured = open && sum.items.find(row => row.id === open.id);
  return <>
    <KpiRow>
      <Kpi icon={Play} label="playCount" value={metrics.error ? null : sum.plays} note="verifiedRunsOnly" t={t}/>
      <Kpi icon={Target} label="successRate" value={sum.success} t={t}/>
      <Kpi icon={Zap} label="avgResponse" value={sum.reaction} t={t}/>
      <Kpi icon={Flag} label="abandonedGames" value={sum.abandoned} t={t}/>
    </KpiRow>
    {metrics.error && <LoadError error={metrics.error} title="metricsUnavailable" onRetry={() => void metrics.refetch()} t={t}/>}
    <Filters {...{search, setSearch, category, setCategory, categories, days, setDays, t}} onRefresh={() => { void history.refetch(); void metrics.refetch(); }}/>
    <section className="rr-card">
      <div className="toolbar rr-card-head"><div><h3>{t("catalog")}</h3><p className="rr-note">{t("catalogSource")}</p></div>
        {onConfigure && <Button className="primary" onClick={onConfigure}><Settings size={16} aria-hidden="true"/> {t("editConfiguration")}</Button>}</div>
      {legacy && <p className="rr-note" role="status">{t("catalogLegacyBackend")}</p>}
      {!shown.length ? <p className="empty">{t("noResults")}</p> : <div className="table-scroll"><table className="rr-wide"><thead><tr>
        <th scope="col">#</th>{["game", "category", "difficulty", "status", "lastUpdated", "actions"].map(key => <th key={key} scope="col">{t(key)}</th>)}
      </tr></thead><tbody>{shown.map((game, index) => <tr key={game.id}>
        <td>{index + 1}</td>
        <td><span className="rr-game"><span className="rr-kpi-icon" aria-hidden="true"><Gamepad2 size={16}/></span>
          <span><strong>{gameName(game.id, t)}</strong><small>{game.id}</small></span></span></td>
        <td>{game.category ? <span className={"rr-badge rr-cat rr-cat-" + game.category}>{t(game.category)}</span> : "—"}</td>
        <td><Difficulty min={game.min} max={game.max} t={t}/></td>
        <td><Status value={game.enabled ? "ACTIVE" : "INACTIVE"} t={t}/></td>
        <td>{Object.keys(game.entry).length ? when(published?.publishedAt) ?? "—" : t("defaultConfig")}</td>
        <td><Button onClick={() => setOpen(game)}>{t("details")}</Button></td>
      </tr>)}</tbody></table></div>}
    </section>
    {open && <Drawer title={gameName(open.id, t)} onClose={() => setOpen(undefined)} t={t}>
      <dl className="rr-rows">
        <div><dt>{t("gameId")}</dt><dd><code>{open.id}</code></dd></div>
        <div><dt>{t("category")}</dt><dd>{open.category ? t(open.category) : "—"}</dd></div>
        <div><dt>{t("status")}</dt><dd><Status value={open.enabled ? "ACTIVE" : "INACTIVE"} t={t}/></dd></div>
        <div><dt>{t("difficulty")}</dt><dd><Difficulty min={open.min} max={open.max} t={t}/></dd></div>
      </dl>
      <h4>{t("performance")}</h4>
      {measured ? <dl className="rr-rows">
        <div><dt>{t("times_played")}</dt><dd>{text(measured.times_played)}</dd></div>
        <div><dt>{t("correct_rate")}</dt><dd>{percent(measured.correct_rate) ?? "—"}</dd></div>
        <div><dt>{t("timeout_rate")}</dt><dd>{percent(measured.timeout_rate) ?? "—"}</dd></div>
        <div><dt>{t("average_reaction_ms")}</dt><dd>{text(measured.average_reaction_ms) || "—"}</dd></div>
      </dl> : <p className="empty">{t("noVerifiedPlays")}</p>}
      <details className="rr-card"><summary>{t("technical")}</summary>
        {Object.keys(open.entry).length ? <Display value={open.entry} t={t}/> : <p className="empty">{t("defaultConfig")}</p>}</details>
    </Drawer>}
  </>;
}

function Performance({ t }: { t: Localize }) {
  const [days, setDays] = useState(7);
  const [search, setSearch] = useState("");
  const metrics = useMetrics(days);
  const sum = totals(metrics.data);
  return <>
    <Filters {...{search, setSearch, days, setDays, t}} onRefresh={() => void metrics.refetch()}/>
    {metrics.error ? <LoadError error={metrics.error} title="metricsUnavailable" onRetry={() => void metrics.refetch()} t={t}/> :
      metrics.isPending ? <Skeleton rows={4}/> : <>
        <p className="rr-note">{t("source")}: {text(record(metrics.data).source)}</p>
        <section className="rr-card"><DataTable t={t} columns={["game", "times_played", "selection_frequency", "correct_rate", "timeout_rate", "average_reaction_ms"]}
          items={sum.items.filter(row => matches(text(row.id), search, t)).map(row => ({...row, game: gameName(text(row.id), t),
            selection_frequency: percent(row.selection_frequency), correct_rate: percent(row.correct_rate), timeout_rate: percent(row.timeout_rate)}))}/></section>
        {sum.unavailable.length > 0 && <details className="rr-card"><summary>{t("unavailableMetrics")} ({sum.unavailable.length})</summary>
          <p className="rr-chips">{sum.unavailable.map(key => <span key={key} className="rr-badge">{t(key)}</span>)}</p></details>}
      </>}
  </>;
}

function VersionHistory({ t, history }: { t: Localize; history: History }) {
  if (history.error) return <LoadError error={history.error} title="historyUnavailable" onRetry={() => void history.refetch()} t={t}/>;
  if (history.isPending) return <Skeleton/>;
  const data = record(history.data);
  return <section className="rr-card"><p className="rr-note">{t("currentVersion")}: {text(data.current_version) || "—"}</p>
    <DataTable t={t} columns={["version", "status", "note", "minClientVersion", "createdBy", "createdAt", "publishedAt"]}
      items={records(data.items).map(row => ({...row, status: <Status value={text(row.status)} t={t}/>,
        createdAt: when(row.createdAt), publishedAt: when(row.publishedAt)}))}/></section>;
}

export function MiniGames({ t, allowed, configuration, initialTab }: { t: Localize; allowed: (op: Operation) => boolean; configuration: ReactNode; initialTab?: string }) {
  const tabs = ([["catalog", Gamepad2, "/config/{domain}"], ["performance", BarChart3, "/minigames/metrics"], ["configuration", Settings, "/config/{domain}"],
    ["versionHistory", History, "/config/{domain}"]] as const).filter(([, , path]) => allowed(operation(path)));
  const [tab, setTab] = useState<string>(tabs.some(([key]) => key === initialTab) ? initialTab! : tabs[0]?.[0] ?? "");
  const history = useHistory(tab === "catalog" || tab === "versionHistory");
  return <div className="rr-overview">
    <div className="rr-banners">
      <section className="rr-banner rr-banner-warn" aria-label={t("clientCompatibility")}>
        <TriangleAlert size={22} aria-hidden="true"/><div><strong>{t("clientCompatibility")}</strong><p>{t("gamesWarning")}</p></div></section>
      <section className="rr-banner" aria-label={t("clientSync")}>
        <Link2Off size={22} aria-hidden="true"/><div><strong>{t("clientSync")}</strong><p>{t("lastSync")}: —</p></div>
        <span className="rr-badge rr-status-finalizing">{t("notSupported")}</span></section>
    </div>
    {!tabs.length ? <p>{t("noAccess")}</p> : <>
      <Tabs label="minigames" tabs={tabs.map(([key, icon]) => [key, icon])} value={tab} onChange={setTab} t={t}/>
      {tab === "catalog" && <Catalog t={t} history={history} onConfigure={tabs.some(([key]) => key === "configuration") ? () => setTab("configuration") : undefined}/>}
      {tab === "performance" && <Performance t={t}/>}
      {tab === "configuration" && configuration}
      {tab === "versionHistory" && <VersionHistory t={t} history={history}/>}
    </>}
  </div>;
}
