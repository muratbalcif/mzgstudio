import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowLeftRight, BarChart3, CalendarCheck, Coins, Filter, Flame, Gift, History, Lock, PlayCircle, Settings, ShieldCheck, Swords, Tag, Trophy } from "lucide-react";
import { schemas, type Field } from "@mzg/shared/reflex-rush";
import { Button } from "@mzg/ui";
import { call, record, records, text, type Data } from "./client";
import { Drawer, Kpi, KpiRow, LoadError, Pager, Skeleton, Status, Tabs } from "./kit";
import { QueryState, canRead, useResource, type ManagementProps } from "./management";
import { DataTable, Display, Fields, MutationForm, fieldValues, istanbulInput, operation, type Localize } from "./operation";

const sc = (value: unknown) => typeof value === "number" ? `${value.toLocaleString()} SC` : "—";
const when = (value: unknown) => value ? istanbulInput(value).replace("T", " ") : "—";
// Ledger amounts are always positive; the type carries the direction (admin corrections use CREDIT/DEBIT).
const outflow = (kind: unknown) => kind === "SPEND" || kind === "DEBIT";
const leagues = ["bronze", "silver", "gold", "platinum", "diamond", "master", "legend"];

/** Backend-managed (deploy-only) versus remotely editable, stated on every rule block. */
function Managed({ remote, t }: { remote?: boolean; t: Localize }) {
  return <span className={"rr-badge " + (remote ? "rr-status-enabled" : "rr-managed")}>
    {remote ? <Settings size={12} aria-hidden="true"/> : <Lock size={12} aria-hidden="true"/>} {t(remote ? "remotelyEditable" : "backendManaged")}</span>;
}

function Block({ icon: Icon, title, note, remote, t, children }: {
  icon: typeof Gift; title: string; note?: string; remote?: boolean; t: Localize; children: React.ReactNode;
}) {
  return <section className="rr-card rr-block">
    <header><Icon size={18} aria-hidden="true"/><div><h3>{t(title)}</h3>{note && <p className="rr-note">{note}</p>}</div><Managed remote={remote} t={t}/></header>
    {children}
  </section>;
}

function Rows({ rows }: { rows: [string, string][] }) {
  return <dl className="rr-pairs">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function RewardRules({ data, t }: { data: Data; t: Localize }) {
  const daily = record(data.daily_challenge);
  const duel = record(data.duel_rewards);
  const ads = record(data.rewarded_ads);
  const adRules = record(ads.rules);
  const season = record(data.season_rewards_default);
  const byLeague = record(season.by_league);
  const streak = records(daily.streak_milestones);
  return <>
    <KpiRow>
      <Kpi icon={CalendarCheck} label="dailyChallengeReward" value={sc(daily.completion_sc)} t={t}/>
      <Kpi icon={Swords} label="duelCompletionReward" value={sc(duel.completionSc)} t={t}/>
      <Kpi icon={PlayCircle} label="rewardedAdReward" value={sc(record(adRules.shop_bonus).amount)} t={t}/>
      <Kpi icon={Gift} label="dailyBonusReward" value={sc(record(adRules.daily_bonus).amount)} t={t}/>
    </KpiRow>
    <div className="rr-split">
      <div className="rr-stack">
        <Block icon={Flame} title="dailyStreakRewards" remote t={t}>
          <table className="rr-compact"><thead><tr><th scope="col">{t("streakDays")}</th><th scope="col">{t("reward")}</th></tr></thead>
            <tbody>{streak.map(row => <tr key={text(row.streak)}><td><Flame size={14} aria-hidden="true"/> {t("daysCount").replace("{n}", text(row.streak))}</td><td>{sc(row.sc)}</td></tr>)}</tbody></table>
        </Block>
        <Block icon={Swords} title="duelRewards" remote t={t}>
          <Rows rows={[[t("completion"), sc(duel.completionSc)], [t("victoryBonus"), sc(duel.victoryBonusSc)], [t("drawBonus"), sc(duel.drawBonusSc)],
            [t("dailyRewardedDuels"), text(duel.dailyRewardedDuels) || "—"]]}/>
        </Block>
        <Block icon={PlayCircle} title="rewardedAdRules" t={t}>
          <Rows rows={[...Object.entries(adRules).map(([key, rule]): [string, string] =>
            [t(key), `${sc(record(rule).amount)} · ${t("perDayLimit").replace("{n}", text(record(rule).perDay))}`]),
            [t("currencyRewardsPerDay"), text(ads.currency_rewards_per_day) || "—"]]}/>
        </Block>
      </div>
      <Block icon={Trophy} title="seasonRewards" t={t}
        note={t("seasonRewardsNote").replace("{n}", text(season.min_verified_matches) || "—")}>
        <table className="rr-compact"><thead><tr>{["league", "scReward", "cosmeticReward"].map(key => <th key={key} scope="col">{t(key)}</th>)}</tr></thead>
          <tbody>{leagues.filter(key => key in byLeague).map(key => {
            const reward = record(byLeague[key]);
            const cosmetics = Array.isArray(reward.cosmetics) ? reward.cosmetics.map(text) : [];
            return <tr key={key}><td><Trophy size={16} className={"rr-league-icon rr-league-" + key} aria-hidden="true"/> {t(key)}</td>
              <td>{sc(reward.sc)}</td><td>{cosmetics.length ? cosmetics.join(", ") : "—"}</td></tr>;
          })}</tbody></table>
      </Block>
    </div>
  </>;
}

function Catalog({ props }: { props: ManagementProps }) {
  const { t, allowed } = props;
  const catalog = useResource("/economy/cosmetics");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [open, setOpen] = useState("");
  const update = operation("/economy/cosmetics/{id}", "PATCH");
  if (catalog.error || catalog.isPending) return <QueryState query={catalog} t={t} title="catalogUnavailable"/>;
  const data = record(catalog.data);
  const items = records(data.items);
  const categories = [...new Set(items.map(row => text(row.category)))].sort();
  const needle = search.trim().toLowerCase();
  const shown = items.filter(row => (!category || row.category === category) &&
    (!needle || [row.id, row.titleKey, t(text(row.titleKey))].some(value => text(value).toLowerCase().includes(needle))));
  const item = items.find(row => row.id === open);
  return <>
    <div className="rr-filter-row">
      <input type="search" aria-label={t("search")} placeholder={t("searchCosmetic")} value={search} onChange={event => setSearch(event.target.value)}/>
      <select aria-label={t("category")} value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">{t("allCategories")}</option>{categories.map(value => <option key={value} value={value}>{t(value)}</option>)}</select>
    </div>
    <section className="rr-card">
      <DataTable t={t} columns={["name", "category", "rarity", "price", "unlockPolicy", "status"]} onOpen={row => setOpen(text(row.id))}
        items={shown.map(row => ({...row, name: t(text(row.titleKey)), category: t(text(row.category)),
          rarity: <span className={"rr-badge rr-rarity-" + text(row.rarity).toLowerCase()}>{t(text(row.rarity))}</span>,
          price: sc(row.priceSc), unlockPolicy: t(text(row.unlockPolicy)), status: <Status value={row.enabled ? "ENABLED" : "DISABLED"} t={t}/>}))}/>
      <p className="rr-note">{t("catalogCount").replace("{n}", String(shown.length)).replace("{total}", String(items.length))}</p>
    </section>
    {records(data.bundles).length > 0 && <details className="rr-card"><summary>{t("bundles")} ({records(data.bundles).length})</summary>
      <DataTable t={t} columns={["name", "price", "items", "status"]} items={records(data.bundles).map(row => ({name: t(text(row.titleKey ?? row.id)),
        price: sc(row.priceSc), items: records(row.items).length, status: <Status value={row.enabled === false ? "DISABLED" : "ENABLED"} t={t}/>}))}/></details>}
    {item && <Drawer title={t(text(item.titleKey))} onClose={() => setOpen("")} t={t}>
      <Rows rows={[[t("category"), t(text(item.category))], [t("rarity"), t(text(item.rarity))], [t("price"), sc(item.priceSc)],
        [t("unlockPolicy"), t(text(item.unlockPolicy))], [t("requiredPlayerLevel"), text(item.requiredPlayerLevel)],
        [t("availabilityPolicy"), t(text(item.availabilityPolicy))]]}/>
      {allowed(update) ? <MutationForm key={text(item.id) + text(item.catalogVersion)} op={update} params={{id: text(item.id)}} title={t("editCosmetic")} t={t}
        override={{price_sc: {type: "integer", minimum: 0, maximum: 100000}, enabled: {type: "boolean"}, sort_order: {type: "integer", minimum: 0, maximum: 100000},
          reason: {required: true, minLength: 3, maxLength: 500}}}
        defaults={{price_sc: item.priceSc, enabled: item.enabled, sort_order: item.sortOrder}}
        extraFields={{render: <p className="rr-note">{t("catalogVersionGuard")}</p>, parse: () => ({expected_catalog_version: item.catalogVersion})}}/> :
        <p className="rr-note">{t("readOnlyCatalog")}</p>}
      <details className="rr-card"><summary>{t("technical")}</summary>
        <Rows rows={[[t("id"), text(item.id)], [t("catalogVersion"), text(item.catalogVersion)], [t("titleKey"), text(item.titleKey)]]}/></details>
    </Drawer>}
  </>;
}

type Filters = { player_id: string; source_type: string; from: string; to: string };

function Transactions({ t }: { t: Localize }) {
  const [filters, setFilters] = useState<Filters>({player_id: "", source_type: "", from: "", to: ""});
  const [drawer, setDrawer] = useState(false);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [open, setOpen] = useState<Data>();
  const search = new URLSearchParams(Object.entries({...filters, from: filters.from && new Date(filters.from).toISOString(),
    to: filters.to && new Date(filters.to).toISOString()}).filter(([, value]) => value));
  const pages = useInfiniteQuery({
    queryKey: ["rr", "/economy/transactions", search.toString()], initialPageParam: "",
    queryFn: ({pageParam}) => call("/economy/transactions?limit=100" + (search.size ? "&" + search : "") + (pageParam ? "&cursor=" + encodeURIComponent(pageParam) : "")),
    getNextPageParam: last => text(record(last).next_cursor) || undefined,
  });
  const rows = pages.data?.pages.flatMap(item => records(record(item).items)) ?? [];
  const active = Object.values(filters).filter(Boolean).length;
  const goTo = (next: number) => { if ((next + 1) * size > rows.length && pages.hasNextPage) void pages.fetchNextPage(); setPage(next); };
  return <>
    <div className="rr-filter-row">
      <span className="rr-note">{t(active ? "filtersActive" : "lastSevenDays").replace("{n}", String(active))}</span>
      <Button onClick={() => setDrawer(true)}><Filter size={16} aria-hidden="true"/> {t("filters")}{active ? ` (${active})` : ""}</Button>
    </div>
    {pages.error ? <LoadError error={pages.error} title="transactionsUnavailable" onRetry={() => void pages.refetch()} t={t}/> :
      pages.isPending ? <Skeleton rows={5}/> : <section className="rr-card">
        <DataTable t={t} columns={["createdAt", "type", "amount", "source", "status"]} onOpen={setOpen}
          items={rows.slice(page * size, (page + 1) * size).map(row => ({...row, createdAt: when(row.createdAt), type: t(text(row.transactionType)),
            amount: <span className={outflow(row.transactionType) ? "rr-negative" : "rr-positive"}>{(outflow(row.transactionType) ? "−" : "+") + sc(row.amount)}</span>,
            source: t(text(row.sourceType)), status: <Status value={text(row.synchronizationStatus)} t={t}/>}))}/>
        <Pager page={page} size={size} total={rows.length} more={pages.hasNextPage} onPage={goTo} onSize={value => { setSize(value); setPage(0); }} t={t}/>
      </section>}
    {drawer && <Drawer title={t("filters")} onClose={() => setDrawer(false)} t={t}>
      <form className="form-grid" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setFilters({player_id: text(form.get("player_id")).trim(), source_type: text(form.get("source_type")).trim(), from: text(form.get("from")), to: text(form.get("to"))});
        setPage(0); setDrawer(false);
      }}>
        <label>{t("playerId")}<input name="player_id" defaultValue={filters.player_id} pattern="[0-9a-fA-F-]{36}"/></label>
        <label>{t("source")}<input name="source_type" defaultValue={filters.source_type} maxLength={40}/></label>
        <label>{t("from")}<input type="datetime-local" name="from" defaultValue={filters.from}/></label>
        <label>{t("to")}<input type="datetime-local" name="to" defaultValue={filters.to}/></label>
        <div className="toolbar"><Button type="submit" className="primary">{t("apply")}</Button>
          <Button type="button" onClick={() => { setFilters({player_id: "", source_type: "", from: "", to: ""}); setPage(0); setDrawer(false); }}>{t("clear")}</Button></div>
      </form>
    </Drawer>}
    {open && <Drawer title={t("transaction")} onClose={() => setOpen(undefined)} t={t}>
      <Rows rows={[[t("createdAt"), when(open.createdAt)], [t("type"), t(text(open.transactionType))], [t("amount"), sc(open.amount)],
        [t("source"), t(text(open.sourceType))], [t("status"), t(text(open.synchronizationStatus))]]}/>
      <details className="rr-card"><summary>{t("technical")}</summary>
        <Rows rows={[[t("id"), text(open.id)], [t("playerId"), text(open.playerId)], [t("sourceId"), text(open.sourceId)], [t("currency"), text(open.currencyCode)]]}/></details>
    </Drawer>}
  </>;
}

function Analytics({ t }: { t: Localize }) {
  const [days, setDays] = useState(7);
  const [to] = useState(() => new Date().toISOString());
  const from = new Date(Date.parse(to) - days * 86_400_000).toISOString();
  const overview = useResource(`/analytics/overview?from=${from}&to=${to}`, true, days);
  if (overview.error || overview.isPending) return <QueryState query={overview} t={t} title="economyAnalyticsUnavailable"/>;
  const metric = record(record(record(overview.data).server_verified).economy);
  const rows = Array.isArray(metric.value) ? records(metric.value) : null;
  const sum = (filter: (row: Data) => boolean) => rows ? rows.filter(filter).reduce((n, row) => n + Number(row.sc ?? 0), 0) : null;
  const sources = sum(row => !outflow(row.kind));
  const sinks = sum(row => outflow(row.kind));
  return <>
    <div className="rr-filter-row"><select aria-label={t("range")} value={days} onChange={event => setDays(Number(event.target.value))}>
      {[1, 7, 30].map(value => <option key={value} value={value}>{t("lastDays").replace("{n}", String(value))}</option>)}</select></div>
    <KpiRow>
      <Kpi icon={Coins} label="scIssued" value={sources === null ? null : sc(sources)} t={t}/>
      <Kpi icon={ArrowLeftRight} label="scSpent" value={sinks === null ? null : sc(sinks)} t={t}/>
      <Kpi icon={BarChart3} label="netCirculation" value={sources === null || sinks === null ? null : sc(sources - sinks)} t={t}/>
      <Kpi icon={ShieldCheck} label="ledgerTransactions" value={rows ? rows.reduce((n, row) => n + Number(row.transactions ?? 0), 0) : null} t={t}/>
    </KpiRow>
    <p className="rr-note">{t("source")}: {text(metric.source) || "—"}</p>
    {rows ? <div className="rr-split">
      {(["sources", "sinks"] as const).map(kind => <section key={kind} className="rr-card"><h3>{t(kind === "sources" ? "currencySources" : "currencySinks")}</h3>
        <DataTable t={t} columns={["source", "transactions", "sc"]} items={rows.filter(row => kind === "sources" ? !outflow(row.kind) : outflow(row.kind))
          .map(row => ({source: t(text(row.source)), transactions: row.transactions, sc: sc(Number(row.sc))}))}/></section>)}
    </div> : <p className="empty">{t("economyAnalyticsScoped")}</p>}
  </>;
}

const reward = (maximum = 10_000): Field => ({type:"integer", minimum:0, maximum, required:true});

/** Economy policy draft: the server re-validates every bound; env grant limits stay the ceiling. */
function EconomyDraft({ data, t, onSaved }: { data: Data; t: Localize; onSaved: (row: unknown) => void }) {
  const daily = record(data.daily_challenge), duel = record(data.duel_rewards), limits = record(data.admin_limits), env = record(data.env_limits);
  const streaks = records(daily.streak_milestones);
  const fields: Record<string, Field> = {
    daily_completion_sc: reward(),
    ...Object.fromEntries(streaks.map(row => ["streak_" + text(row.streak), reward()])),
    duel_completion_sc: reward(), duel_victory_bonus_sc: reward(), duel_draw_bonus_sc: reward(), duel_daily_rewarded: reward(50),
    admin_large_grant_sc: {type:"integer", minimum:1, maximum:Number(env.large_grant_sc) || 10_000_000, required:true},
    admin_max_grant_sc: {type:"integer", minimum:1, maximum:Number(env.max_grant_sc) || 10_000_000, required:true},
  };
  const defaults = {
    daily_completion_sc: daily.completion_sc, ...Object.fromEntries(streaks.map(row => ["streak_" + text(row.streak), row.sc])),
    duel_completion_sc: duel.completionSc, duel_victory_bonus_sc: duel.victoryBonusSc, duel_draw_bonus_sc: duel.drawBonusSc,
    duel_daily_rewarded: duel.dailyRewardedDuels, admin_large_grant_sc: limits.large_grant_sc, admin_max_grant_sc: limits.max_grant_sc,
  };
  return <MutationForm op={operation("/config/{domain}/drafts", "POST")} params={{domain:"economy"}} t={t} title={t("createEconomyDraft")} open
    onSuccess={onSaved} override={{note:{maxLength:500}}} extraFields={{
      render:<div className="form-grid"><Fields fields={fields} defaults={defaults} t={t}/></div>,
      parse: form => {
        const values = fieldValues(form, fields) as Record<string, number>;
        const streak_milestones = Object.fromEntries(streaks.map(row => [text(row.streak), values["streak_" + text(row.streak)]]));
        const payload = Object.fromEntries(Object.entries(values).filter(([key]) => !key.startsWith("streak_")));
        return {payload:{...payload, streak_milestones}};
      },
    }}/>;
}

function EconomyVersion({ row, current, writable, t }: { row: Data; current: unknown; writable: boolean; t: Localize }) {
  const version = text(row.version);
  const preview = useResource(`/config/economy/${version}/preview`, true, current);
  const diff = record(preview.data);
  const valid = diff.valid === true;
  const draft = row.status === "DRAFT";
  const stale = draft && Number(row.version) <= Number(current);
  return <section className="rr-subpanel">
    <h3>{t("version")} {version} · {t(text(row.status))}</h3>
    <QueryState query={preview} t={t}/>
    {preview.data !== undefined && <>
      <span className="status">{t(valid ? "validationPassed" : "CONFIG_INVALID")}</span>
      {!!records(diff.changes).length && <DataTable items={records(diff.changes)} columns={["key", "before", "after"]} t={t}/>}
      {Array.isArray(diff.errors) && diff.errors.map((error, index) => <p role="alert" key={index}>{text(error)}</p>)}
    </>}
    <details><summary>{t("policyPayload")}</summary><Display value={row.payload} t={t}/></details>
    {stale && <p className="rr-note">{t("CONFIG_STALE_DRAFT")}</p>}
    {writable && draft && !stale && valid && !preview.isFetching && !preview.isError &&
      <MutationForm key={text(current)} op={operation("/config/{domain}/{version}/publish", "POST")} title={t("publishEconomyPolicy")}
        params={{domain:"economy", version}} t={t}/>}
    {writable && draft && <MutationForm op={operation("/config/{domain}/{version}/discard", "POST")}
      params={{domain:"economy", version}} title={t("discardDraft")} t={t}/>}
    {writable && row.status === "SUPERSEDED" && valid && !preview.isError &&
      <MutationForm op={operation("/config/{domain}/rollback", "POST")} params={{domain:"economy"}} title={t("restoreEconomyVersion")}
        override={{reason:schemas.ConfigRollbackDto.reason}} extraFields={{render:null, parse:() => ({to_version:Number(version)})}} t={t}/>}
  </section>;
}

function Configuration({ data, props }: { data: Data; props: ManagementProps }) {
  const { t, allowed, permissions } = props;
  const limits = record(data.admin_limits);
  const env = record(data.env_limits);
  const live = record(record(data.rewarded_ads).live_policy);
  const economyLive = record(data.live_policy);
  const historyAllowed = canRead(props, "/config/{domain}");
  const writable = allowed(operation("/config/{domain}/drafts", "POST")) && permissions.includes("liveconfig.economy.write");
  const history = useResource("/config/economy", historyAllowed);
  const versions = records(record(history.data).items);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState("");
  const active = versions.find(row => text(row.version) === selected);
  const current = record(history.data).current_version;
  return <>
    <div className="rr-split">
      <Block icon={Coins} title="economyPolicy" remote t={t} note={t("economyPolicyNote")}>
        <Rows rows={[[t("publishedVersion"), economyLive.version ? "v" + text(economyLive.version) : t("codeDefaults")], [t("publishedAt"), when(economyLive.published_at)]]}/>
        {writable && <div className="toolbar"><Button className="primary" onClick={() => setEditing(true)}><Settings size={16} aria-hidden="true"/> {t("editEconomyPolicy")}</Button></div>}
      </Block>
      <Block icon={ShieldCheck} title="administrativeLimits" remote t={t} note={t("adminLimitsNote")}>
        <Rows rows={[[t("largeGrantThreshold"), sc(limits.large_grant_sc)], [t("maximumGrant"), sc(limits.max_grant_sc)],
          [t("envCeiling"), `${sc(env.large_grant_sc)} · ${sc(env.max_grant_sc)}`]]}/>
      </Block>
      <Block icon={Settings} title="adPolicyLive" remote t={t} note={t("adPolicyLiveNote")}>
        <Rows rows={[[t("publishedVersion"), live.version === undefined ? "—" : "v" + text(live.version)], [t("publishedAt"), when(live.published_at)]]}/>
        <a href="#apps/reflex-rush/ads">{t("openAdvertisements")}</a>
        <details><summary>{t("technical")}</summary><Display value={live.payload} t={t}/></details>
      </Block>
      <Block icon={Tag} title="cosmeticPricing" remote t={t} note={t("cosmeticPricingNote")}><span/></Block>
      <Block icon={Lock} title="seasonRewards" t={t} note={t("rewardAmountsNote")}><span/></Block>
    </div>
    {historyAllowed && <section className="rr-card"><h3><History size={16} aria-hidden="true"/> {t("versionHistory")}</h3>
      <QueryState query={history} t={t}/>
      {history.data !== undefined && (versions.length
        ? <DataTable items={versions} columns={["version", "status", "note"]} onOpen={row => setSelected(text(record(row).version))} t={t}/>
        : <p className="empty">{t("noEconomyVersions")}</p>)}
    </section>}
    {editing && <Drawer title={t("editEconomyPolicy")} onClose={() => setEditing(false)} t={t}>
      <EconomyDraft data={data} t={t} onSaved={row => { setEditing(false); setSelected(text(record(row).version)); }}/></Drawer>}
    {active && <Drawer title={t("version") + " " + text(active.version)} onClose={() => setSelected("")} t={t}>
      <EconomyVersion row={active} current={current} writable={writable} t={t}/></Drawer>}
  </>;
}

export function Economy(props: ManagementProps) {
  const { t } = props;
  const readable = canRead(props, "/economy");
  const config = useResource("/economy", readable);
  const tabs = ([["rewardRules", Gift, "/economy"], ["cosmeticCatalog", Tag, "/economy/cosmetics"], ["transactions", ArrowLeftRight, "/economy/transactions"],
    ["economyAnalytics", BarChart3, "/analytics/overview"], ["configuration", Settings, "/economy"]] as const).filter(([, , path]) => canRead(props, path));
  const [tab, setTab] = useState<string>(tabs[0]?.[0] ?? "");
  if (!tabs.length) return <p>{t("noAccess")}</p>;
  return <div className="rr-overview">
    <Tabs label="economy" tabs={tabs.map(([key, icon]) => [key, icon])} value={tab} onChange={setTab} t={t}/>
    {(tab === "rewardRules" || tab === "configuration") && <QueryState query={config} t={t} title="economyUnavailable"/>}
    {tab === "rewardRules" && config.data !== undefined && <RewardRules data={record(config.data)} t={t}/>}
    {tab === "cosmeticCatalog" && <Catalog props={props}/>}
    {tab === "transactions" && <Transactions t={t}/>}
    {tab === "economyAnalytics" && <Analytics t={t}/>}
    {tab === "configuration" && config.data !== undefined && <Configuration data={record(config.data)} props={props}/>}
  </div>;
}
