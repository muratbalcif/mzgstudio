import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, BookOpen, Dumbbell, Flag, Gamepad2, History, Play, RefreshCw, Settings, Shuffle, Smartphone, Target, Zap } from "lucide-react";
import { Button } from "@mzg/ui";
import type { Operation } from "@mzg/shared/reflex-rush";
import { call, record, records, text, type Data } from "./client";
import { Drawer, Kpi, KpiRow, LoadError, Skeleton, Status, Tabs } from "./kit";
import { DataTable, Display, istanbulInput, operation, type Localize } from "./operation";

const ranges = [1, 7, 30];
const percent = (value: unknown) => typeof value === "number" ? `${(value * 100).toFixed(1)}%` : null;
const when = (value: unknown) => value ? istanbulInput(value).replace("T", " ") : null;

// Names come from the backend catalog; older backends send none, so the key is title-cased.
const gameName = (game: { id: string; name?: Data }, t: Localize) =>
  text(game.name?.[t("nameLocale")]) || game.id.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());

type Game = { id: string; name?: Data; category: string; entry: Data; enabled: boolean; min: number; max: number;
  weight: number; modes: string[]; durations: number[]; overridden: boolean;
  /** OS45 read-only metadata (absent on older backends). */
  minDuration?: number; recommendedDuration?: number; difficulties: string[]; competitive?: boolean; catalogVersion?: string;
  /** OS46: category shown to players and core mechanic (absent on older backends). */
  family?: string; mechanic?: string };
const list = (value: unknown, fallback: unknown[]) => (Array.isArray(value) ? value : fallback).map(item => item as never);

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
    // Current backends send the merged values; for older ones, merge the published entry here.
    const merged = row.name ? row : entry;
    return { id, name: row.name ? record(row.name) : undefined, category: text(row.category), entry,
      enabled: row.name ? row.enabled === true : entry.enabled !== false && entry.weight !== 0,
      min: Number(merged.min_difficulty ?? 1), max: Number(merged.max_difficulty ?? 10),
      weight: Number(merged.weight ?? 100), modes: list(merged.modes, []), durations: list(merged.round_durations_ms, []),
      overridden: row.name ? row.overridden === true : Object.keys(entry).length > 0,
      minDuration: typeof row.min_duration_ms === "number" ? row.min_duration_ms : undefined,
      recommendedDuration: typeof row.recommended_duration_ms === "number" ? row.recommended_duration_ms : undefined,
      difficulties: list(row.supported_difficulties, []), competitive: typeof row.competitive === "boolean" ? row.competitive : undefined,
      family: row.family ? text(row.family) : undefined, mechanic: row.mechanic ? text(row.mechanic) : undefined,
      catalogVersion: row.catalog_version ? text(row.catalog_version) : undefined };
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
        <th scope="col">#</th>{["game", "category", "difficulty", "weight", "status", "lastUpdated", "actions"].map(key => <th key={key} scope="col">{t(key)}</th>)}
      </tr></thead><tbody>{shown.map((game, index) => <tr key={game.id}>
        <td>{index + 1}</td>
        <td><span className="rr-game"><span className="rr-kpi-icon" aria-hidden="true"><Gamepad2 size={16}/></span>
          <span><strong>{gameName(game, t)}</strong><small>{game.id}</small></span></span></td>
        <td>{game.category ? <span className={"rr-badge rr-cat rr-cat-" + game.category}>{t(game.category)}</span> : "—"}</td>
        <td><Difficulty min={game.min} max={game.max} t={t}/></td>
        <td>{game.weight}</td>
        <td><Status value={game.enabled ? "ACTIVE" : "INACTIVE"} t={t}/></td>
        <td>{game.overridden ? when(published?.publishedAt) ?? "—" : t("defaultConfig")}</td>
        <td><Button onClick={() => setOpen(game)}>{t("details")}</Button></td>
      </tr>)}</tbody></table></div>}
    </section>
    {open && <Drawer title={gameName(open, t)} onClose={() => setOpen(undefined)} t={t}>
      <dl className="rr-rows">
        <div><dt>{t("gameId")}</dt><dd><code>{open.id}</code></dd></div>
        <div><dt>{t("category")}</dt><dd>{open.category ? t(open.category) : "—"}</dd></div>
        <div><dt>{t("status")}</dt><dd><Status value={open.enabled ? "ACTIVE" : "INACTIVE"} t={t}/></dd></div>
        <div><dt>{t("difficulty")}</dt><dd><Difficulty min={open.min} max={open.max} t={t}/></dd></div>
        <div><dt>{t("weight")}</dt><dd>{open.weight}</dd></div>
        <div><dt>{t("modes")}</dt><dd>{open.modes.length ? open.modes.map(mode => t(mode)).join(", ") : "—"}</dd></div>
        <div><dt>{t("timing")}</dt><dd>{open.durations.length ? open.durations.map(ms => `${ms / 1000} s`).join(", ") : "—"}</dd></div>
        <div><dt>{t("source")}</dt><dd>{t(open.overridden ? "publishedOverride" : "defaultConfig")}</dd></div>
        {open.family && <div><dt>{t("playerCategory")}</dt><dd>{t(open.family)}</dd></div>}
        {open.mechanic && <div><dt>{t("mechanic")}</dt><dd>{open.mechanic.replaceAll("_", " ")}</dd></div>}
        {open.minDuration !== undefined && <div><dt>{t("minDuration")}</dt><dd>{open.minDuration / 1000} s</dd></div>}
        {open.recommendedDuration !== undefined && <div><dt>{t("recommendedDuration")}</dt><dd>{open.recommendedDuration / 1000} s</dd></div>}
        {open.difficulties.length > 0 && <div><dt>{t("supportedDifficulties")}</dt><dd>{open.difficulties.map(level => t(level)).join(", ")}</dd></div>}
        {open.competitive !== undefined && <div><dt>{t("competitiveReady")}</dt><dd>{open.competitive ? t("ACTIVE") : t("localOnly")}</dd></div>}
        {open.catalogVersion && <div><dt>{t("catalogVersion")}</dt><dd><code>{open.catalogVersion}</code></dd></div>}
      </dl>
      <h4>{t("verifiedCompetitive")}</h4>
      {measured ? <dl className="rr-rows">
        <div><dt>{t("times_played")}</dt><dd>{text(measured.times_played)}</dd></div>
        <div><dt>{t("correct_rate")}</dt><dd>{percent(measured.correct_rate) ?? "—"}</dd></div>
        <div><dt>{t("timeout_rate")}</dt><dd>{percent(measured.timeout_rate) ?? "—"}</dd></div>
        <div><dt>{t("average_reaction_ms")}</dt><dd>{text(measured.average_reaction_ms) || "—"}</dd></div>
      </dl> : <p className="empty">{t("noVerifiedPlays")}</p>}
      <details className="rr-card"><summary>{t("technical")}</summary>
        {open.overridden ? <Display value={open.entry} t={t}/> : <p className="empty">{t("defaultConfig")}</p>}</details>
    </Drawer>}
  </>;
}

/** Casual telemetry (consented clients) and server-verified competitive rounds, never summed together. */
function Performance({ t, names, casualAllowed }: { t: Localize; names: Record<string, Data>; casualAllowed: boolean }) {
  const [days, setDays] = useState(7);
  const [search, setSearch] = useState("");
  const metrics = useMetrics(days);
  const [to] = useState(() => new Date().toISOString());
  const from = new Date(Date.parse(to) - days * 86_400_000).toISOString();
  const casual = useQuery({queryKey: ["rr", "/analytics/minigames", days], enabled: casualAllowed,
    queryFn: () => call(`/analytics/minigames?from=${from}&to=${to}`)});
  const sum = totals(metrics.data);
  const name = (id: unknown) => gameName({id: text(id), name: names[text(id)]}, t);
  const casualRows = records(record(casual.data).items).filter(row => matches(text(row.game), search, t));
  const total = (key: string) => casual.data === undefined ? null : casualRows.reduce((n, row) => n + Number(row[key] ?? 0), 0);
  const casualPlays = total("casual_plays");
  return <>
    <Filters {...{search, setSearch, days, setDays, t}} onRefresh={() => { void metrics.refetch(); void casual.refetch(); }}/>
    {casualAllowed && <section className="rr-card"><h3>{t("casualTelemetry")}</h3><p className="rr-note">{t("casualSource")}</p>
      {casual.error ? <LoadError error={casual.error} title="metricsUnavailable" onRetry={() => void casual.refetch()} t={t}/> :
        casual.isPending ? <Skeleton rows={3}/> : <>
          <KpiRow>
            <Kpi icon={Play} label="playCount" value={casualPlays} t={t}/>
            <Kpi icon={Target} label="successRate" value={casualPlays ? percent(Number(total("casual_successes")) / casualPlays) : null} t={t}/>
            <Kpi icon={Flag} label="abandonmentRate" value={casualPlays ? percent(Number(total("casual_abandoned")) / casualPlays) : null} t={t}/>
            <Kpi icon={BookOpen} label="tutorialUsage" value={total("tutorials")} t={t}/>
            <Kpi icon={Dumbbell} label="practicePlays" value={total("practice_plays")} t={t}/>
          </KpiRow>
          <DataTable t={t} columns={["game", "casual_plays", "casual_success_rate", "casual_abandonment_rate", "casual_p50", "tutorials", "hints", "practice_plays"]}
            items={casualRows.map(row => ({...row, game: name(row.game), casual_success_rate: percent(row.casual_success_rate),
              casual_abandonment_rate: percent(row.casual_abandonment_rate), casual_p50: typeof row.casual_p50 === "number" ? Math.round(row.casual_p50) : null}))}/>
        </>}
    </section>}
    <section className="rr-card"><h3>{t("verifiedCompetitive")}</h3>
      {metrics.error ? <LoadError error={metrics.error} title="metricsUnavailable" onRetry={() => void metrics.refetch()} t={t}/> :
        metrics.isPending ? <Skeleton rows={4}/> : <>
          <p className="rr-note">{t("source")}: {text(record(metrics.data).source)}</p>
          <DataTable t={t} columns={["game", "times_played", "selection_frequency", "correct_rate", "timeout_rate", "average_reaction_ms"]}
            items={sum.items.filter(row => matches(text(row.id), search, t)).map(row => ({...row, game: name(row.id),
              selection_frequency: percent(row.selection_frequency), correct_rate: percent(row.correct_rate), timeout_rate: percent(row.timeout_rate)}))}/>
        </>}
    </section>
  </>;
}

/** OS46 Game Diversity Analytics: how the client's rotation behaved in casual modes, from consented telemetry only. */
function Diversity({ t, names }: { t: Localize; names: Record<string, Data> }) {
  const [days, setDays] = useState(7);
  const [search, setSearch] = useState("");
  const [to] = useState(() => new Date().toISOString());
  const from = new Date(Date.parse(to) - days * 86_400_000).toISOString();
  const report = useQuery({queryKey: ["rr", "/analytics/minigames", days], queryFn: () => call(`/analytics/minigames?from=${from}&to=${to}`)});
  const data = record(report.data);
  const diversity = record(data.diversity);
  const name = (id: unknown) => gameName({id: text(id), name: names[text(id)]}, t);
  const number = (value: unknown, digits = 0) => typeof value === "number" ? value.toFixed(digits) : null;
  const games = records(data.items).filter(row => Number(row.selected) > 0 && matches(text(row.game), search, t))
    .sort((a, b) => Number(b.selected) - Number(a.selected));
  const played = new Set(records(data.items).filter(row => Number(row.selected) > 0).map(row => text(row.game)));
  const unseen = Object.keys(names).filter(id => !played.has(id));
  return <>
    <Filters {...{search, setSearch, days, setDays, t}} onRefresh={() => void report.refetch()}/>
    {report.error ? <LoadError error={report.error} title="metricsUnavailable" onRetry={() => void report.refetch()} t={t}/> :
      report.isPending ? <Skeleton rows={5}/> : data.diversity === undefined ? <p className="rr-note" role="status">{t("diversityOldBackend")}</p> :
      !diversity.selections ? <p className="empty">{t("diversityNoData")}</p> : <>
        <KpiRow>
          <Kpi icon={Gamepad2} label="uniquePerSession" value={number(diversity.unique_games_per_session, 1)} t={t}/>
          <Kpi icon={Shuffle} label="repeatWithin10" value={percent(diversity.repetition_rate)} t={t}/>
          <Kpi icon={Target} label="challengeVariation" value={percent(diversity.challenge_variation_rate)} t={t}/>
          <Kpi icon={Flag} label="failedGeneration" value={percent(diversity.failed_generation_rate)} t={t}/>
          <Kpi icon={Play} label="completionRate" value={percent(diversity.completion_rate)} t={t}/>
        </KpiRow>
        <section className="rr-card"><h3>{t("diversityTitle")}</h3><p className="rr-note">{t("diversitySource")}</p>
          <dl className="rr-rows">
            <div><dt>{t("selections")}</dt><dd>{text(diversity.selections)}</dd></div>
            <div><dt>{t("playSessions")}</dt><dd>{text(diversity.sessions)}</dd></div>
            <div><dt>{t("catalogCoverage")}</dt><dd>{text(diversity.unique_games)} / {text(diversity.catalog_games)}</dd></div>
            <div><dt>{t("mechanicRepeat")}</dt><dd>{percent(diversity.mechanic_repetition_rate) ?? "—"}</dd></div>
            <div><dt>{t("categoryStreak")}</dt><dd>{percent(diversity.category_streak_rate) ?? "—"}</dd></div>
            <div><dt>{t("average_reaction_ms")}</dt><dd>{number(diversity.average_reaction_ms) ?? "—"}</dd></div>
          </dl></section>
        <section className="rr-card"><h3>{t("categoryDistribution")}</h3>
          <DataTable t={t} columns={["category", "gamesShown", "selections", "share"]}
            items={records(diversity.categories).map(row => ({...row, gamesShown: row.games, category: t(text(row.family)), share: percent(row.share)}))}/></section>
        {records(diversity.relaxed).length > 0 && <section className="rr-card"><h3>{t("relaxedRules")}</h3><p className="rr-note">{t("relaxedNote")}</p>
          <DataTable t={t} columns={["relaxedReason", "selections", "share"]}
            items={records(diversity.relaxed).map(row => ({...row, relaxedReason: t("relaxed_" + text(row.reason)), share: percent(row.share)}))}/></section>}
        <section className="rr-card"><h3>{t("mostPlayed")}</h3><p className="rr-note">{t("mostPlayedNote")}</p>
          <DataTable t={t} columns={["game", "category", "selected", "selection_frequency", "repetition_rate", "abandonment_rate"]}
            items={games.map(row => ({...row, game: name(row.game), category: row.family ? t(text(row.family)) : "—",
              selection_frequency: percent(row.selection_frequency), repetition_rate: percent(row.repetition_rate), abandonment_rate: percent(row.abandonment_rate)}))}/></section>
        {unseen.length > 0 && <section className="rr-card"><h3>{t("neverShown")} ({unseen.length})</h3><p>{unseen.map(name).join(", ")}</p></section>}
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

const semver = (value: string) => value.split(".").map(Number);
const atLeast = (version: string, minimum: string) => {
  const [a, b] = [semver(version), semver(minimum)];
  for (let index = 0; index < 3; index++) if (a[index] !== b[index]) return a[index] > b[index];
  return true;
};

/** Published version, versions clients report applying, and app-version compatibility, all measured; nothing assumed. */
function SyncBanner({ t, history }: { t: Localize; history: History }) {
  const data = record(history.data);
  const sync = data.client_sync === undefined ? undefined : record(data.client_sync);
  const published = records(data.items).find(row => row.status === "PUBLISHED");
  const minimum = text(published?.minClientVersion);
  const applied = records(sync?.applied_versions);
  const apps = records(sync?.app_versions);
  const current = Number(data.current_version ?? 0);
  const onCurrent = applied.filter(row => Number(row.version) === current).reduce((n, row) => n + Number(row.players), 0);
  const reporting = apps.reduce((n, row) => n + Number(row.reporting), 0);
  const incompatible = minimum ? apps.filter(row => !atLeast(text(row.app_version), minimum)).reduce((n, row) => n + Number(row.players), 0) : 0;
  if (history.isPending) return <Skeleton rows={1}/>;
  return <div className="rr-banners">
    <section className="rr-banner" aria-label={t("clientSync")}>
      <RefreshCw size={22} aria-hidden="true"/>
      <div><strong>{t("clientSync")}</strong>
        {sync ? <p>{t("publishedVersion")}: v{current} · {t("appliedByPlayers").replace("{n}", String(onCurrent)).replace("{total}", String(reporting))}
          · {t("lastSync")}: {when(sync.last_sync_at) ?? t("noReports")}</p> : <p>{t("syncNotReported")}</p>}</div>
      {sync && <Status value={!reporting ? "NO_DATA" : onCurrent === reporting ? "IN_SYNC" : "PARTIAL"} t={t}/>}
    </section>
    <section className="rr-banner" aria-label={t("clientCompatibility")}>
      <Smartphone size={22} aria-hidden="true"/>
      <div><strong>{t("clientCompatibility")}</strong>
        <p>{t("min_client_version")}: {minimum || t("none")}{sync && apps.length > 0 && <> · {apps.slice(0, 3).map(row =>
          `${text(row.platform)} ${text(row.app_version)} (${text(row.players)})`).join(", ")}</>}</p></div>
      {sync && minimum && <Status value={incompatible ? "OUTDATED_CLIENTS" : "COMPATIBLE"} t={t}/>}
    </section>
    {applied.length > 1 && <details className="rr-card"><summary>{t("appliedVersions")}</summary>
      <DataTable t={t} columns={["version", "players", "runs", "last_seen"]} items={applied.map(row => ({...row, last_seen: when(row.last_seen)}))}/></details>}
  </div>;
}

export function MiniGames({ t, allowed, configuration, initialTab }: { t: Localize; allowed: (op: Operation) => boolean; configuration: ReactNode; initialTab?: string }) {
  const tabs = ([["catalog", Gamepad2, "/config/{domain}"], ["performance", BarChart3, "/minigames/metrics"], ["diversity", Shuffle, "/analytics/minigames"], ["configuration", Settings, "/config/{domain}"],
    ["versionHistory", History, "/config/{domain}"]] as const).filter(([, , path]) => allowed(operation(path)));
  const [tab, setTab] = useState<string>(tabs.some(([key]) => key === initialTab) ? initialTab! : tabs[0]?.[0] ?? "");
  const readable = allowed(operation("/config/{domain}"));
  const history = useHistory(readable);
  const names = Object.fromEntries(records(record(history.data).catalog).map(row => [text(row.id), record(row.name)]));
  return <div className="rr-overview">
    {readable && !history.error && <SyncBanner t={t} history={history}/>}
    {!tabs.length ? <p>{t("noAccess")}</p> : <>
      <Tabs label="minigames" tabs={tabs.map(([key, icon]) => [key, icon])} value={tab} onChange={setTab} t={t}/>
      {tab === "catalog" && <Catalog t={t} history={history} onConfigure={tabs.some(([key]) => key === "configuration") ? () => setTab("configuration") : undefined}/>}
      {tab === "performance" && <Performance t={t} names={names} casualAllowed={allowed(operation("/analytics/minigames"))}/>}
      {tab === "diversity" && <Diversity t={t} names={names}/>}
      {tab === "configuration" && configuration}
      {tab === "versionHistory" && <VersionHistory t={t} history={history}/>}
    </>}
  </div>;
}
