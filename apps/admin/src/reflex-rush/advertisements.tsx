import { useState } from "react";
import { AlertTriangle, BadgeCheck, Gift, History, LayoutDashboard, Megaphone, OctagonX, PanelTop, PlayCircle, Server, Settings, ShieldCheck, Smartphone } from "lucide-react";
import { Button } from "@mzg/ui";
import { Drawer, Kpi, KpiRow, Status, Tabs } from "./kit";
import { schemas, type Field } from "@mzg/shared/reflex-rush";
import { record, records, text, type Data } from "./client";
import { Metrics, QueryState, canRead, useResource, type ManagementProps } from "./management";
import { DataTable, Display, Fields, MutationForm, ReadOperation, fieldValues, operation, type Localize } from "./operation";

const toggles = ["banner_enabled", "interstitial_enabled", "rewarded_continue", "rewarded_double_score", "shop_bonus", "daily_bonus"];
const placements = ["menu_banner", "result_interstitial", "result_continue", "result_double_score", "shop_bonus", "daily_bonus"];
const floors = {
  interstitial_min_completed_runs: 3, interstitial_every_n_completed_runs: 3, interstitial_min_interval_seconds: 120,
  first_session_grace_runs: 2, rewarded_cooldown_seconds: 60,
};
const caps = {interstitial_max_per_session: 4, interstitial_max_per_day: 12, rewarded_max_per_day: 8};
const numbers: Record<string, Field> = Object.fromEntries([
  ...Object.entries(floors).map(([k, n]) => [k, {type:"integer", minimum:n, maximum:100000, required:true}]),
  ...Object.entries(caps).map(([k, n]) => [k, {type:"integer", minimum:0, maximum:n, required:true}]),
  ["shop_bonus_cap", {type:"integer", minimum:0, maximum:5, required:true}],
  ["daily_bonus_cap", {type:"integer", minimum:0, maximum:1, required:true}],
]);
const stopped = { ...Object.fromEntries(toggles.map(key => [key, false])), placements: [],
  rewarded_daily_limits: {shop_bonus:0, daily_bonus:0} };

function PolicyDraft({ policy, minimum, emergency, t, onSaved }: {
  policy: Data; minimum: string; emergency: boolean; t: Localize; onSaved: (data: unknown) => void;
}) {
  const limits = record(policy.rewarded_daily_limits);
  const defaults = {...floors, ...caps, ...policy, shop_bonus_cap: limits.shop_bonus ?? 5, daily_bonus_cap: limits.daily_bonus ?? 1};
  const fields = schemas.ConfigDraftDto;
  return <MutationForm op={operation("/config/{domain}/drafts", "POST")} params={{domain:"ads"}} t={t}
    title={t(emergency ? "adStopDraft" : "createAdDraft")} onSuccess={onSaved}
    override={emergency ? {note:{...fields.note, required:true}} : {min_client_version:fields.min_client_version, note:fields.note}}
    defaults={emergency ? {} : {min_client_version:minimum}}
    extraFields={{
      render: emergency ? <p className="rr-note">{t("adStopEffect")}</p> : <>
        <div className="rr-choice-grid">{toggles.map(key =>
          <label className="check" key={key}><input type="checkbox" name={key} defaultChecked={policy[key] !== false}/>{t(key)}</label>)}</div>
        <h4>{t("adFrequency")}</h4>
        <div className="form-grid"><Fields fields={numbers} defaults={defaults} t={t}/></div>
        <h4>{t("placements")}</h4>
        <div className="rr-choice-grid">{placements.map(key =>
          <label className="check" key={key}><input type="checkbox" name={"placement_" + key}
            defaultChecked={!Array.isArray(policy.placements) || policy.placements.includes(key)}/>{t("placement_" + key)}</label>)}</div>
        <p className="rr-note">{t("rewardAmounts")}</p>
      </>,
      parse: form => {
        if (emergency) return {payload:stopped};
        const {shop_bonus_cap, daily_bonus_cap, ...frequency} = fieldValues(form, numbers);
        const minimum = String(form.get("min_client_version") ?? "").trim();
        if (minimum && !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(minimum)) throw new Error("version");
        return {payload:{...frequency, ...Object.fromEntries(toggles.map(key => [key, form.has(key)])),
          placements:placements.filter(key => form.has("placement_" + key)),
          rewarded_daily_limits:{shop_bonus:shop_bonus_cap, daily_bonus:daily_bonus_cap}}};
      },
    }}/>
}

function VersionDetail({ row, current, t, writable }: {row:Data; current:unknown; t:Localize; writable:boolean}) {
  const version = text(row.version);
  const preview = useResource(`/config/ads/${version}/preview`, true, current);
  const diff = record(preview.data);
  const valid = diff.valid === true;
  const draft = row.status === "DRAFT";
  const stale = draft && Number(row.version) <= Number(current);
  return <section className="rr-subpanel">
    <h3>{t("version")} {version} · {t(text(row.status))}</h3>
    <p>{t("min_client_version")} <strong>{text(row.minClientVersion) || "—"}</strong></p>
    <QueryState query={preview} t={t}/>
    {preview.data !== undefined && <>
      <span className="status">{t(valid ? "validationPassed" : "CONFIG_INVALID")}</span>
      {!!records(diff.changes).length && <DataTable items={records(diff.changes)} columns={["key","before","after"]} t={t}/>}
      {Array.isArray(diff.errors) && diff.errors.map((error, index) => <p role="alert" key={index}>{text(error)}</p>)}
    </>}
    <details><summary>{t("policyPayload")}</summary><Display value={row.payload} t={t}/></details>
    {stale && <p className="rr-note">{t("CONFIG_STALE_DRAFT")}</p>}
    {writable && draft && !stale && valid && !preview.isFetching && !preview.isError &&
      <MutationForm key={text(current)} op={operation("/config/{domain}/{version}/publish","POST")} title={t("publishAdPolicy")}
        params={{domain:"ads",version}} t={t}/>}
    {writable && draft && <MutationForm op={operation("/config/{domain}/{version}/discard","POST")}
      params={{domain:"ads",version}} title={t("discardDraft")} t={t}/>}
    {writable && row.status === "SUPERSEDED" && valid && !preview.isError &&
      <MutationForm op={operation("/config/{domain}/rollback","POST")} params={{domain:"ads"}} title={t("restoreAdVersion")}
        override={{reason:schemas.ConfigRollbackDto.reason}} extraFields={{render:null,parse:()=>({to_version:Number(version)})}} t={t}/>}
  </section>;
}

type Payload = Record<string, unknown>;
const on = (policy: Payload, key: string) => policy[key] !== false;
const placed = (policy: Payload, key: string) => !Array.isArray(policy.placements) || policy.placements.includes(key);
const groups: [string, typeof Megaphone, string[], string[], string[]][] = [
  ["banner", Megaphone, ["banner_enabled"], ["menu_banner"], []],
  ["interstitial", PanelTop, ["interstitial_enabled"], ["result_interstitial"],
    ["interstitial_min_completed_runs", "interstitial_every_n_completed_runs", "interstitial_min_interval_seconds", "interstitial_max_per_session", "interstitial_max_per_day", "first_session_grace_runs"]],
  ["rewarded", Gift, ["rewarded_continue", "rewarded_double_score", "shop_bonus", "daily_bonus"], ["result_continue", "result_double_score", "shop_bonus", "daily_bonus"],
    ["rewarded_cooldown_seconds", "rewarded_max_per_day"]],
];

function PlacementCards({ policy, rewards, t }: { policy: Payload; rewards: Data | undefined; t: Localize }) {
  const limits = record(policy.rewarded_daily_limits);
  return <div className="rr-card-grid">{groups.map(([key, Icon, switches, slots, settings]) => {
    const enabled = switches.some(name => on(policy, name));
    return <section key={key} className="rr-card rr-block">
      <header><Icon size={18} aria-hidden="true"/><div><h3>{t("adGroup_" + key)}</h3></div><Status value={enabled ? "ENABLED" : "DISABLED"} t={t}/></header>
      <ul className="rr-list">{slots.map((slot, index) => <li key={slot}>{t("placement_" + slot)}
        <Status value={on(policy, switches[Math.min(index, switches.length - 1)]) && placed(policy, slot) ? "ENABLED" : "DISABLED"} t={t}/></li>)}</ul>
      {!!settings.length && <dl className="rr-pairs">{settings.map(name => <div key={name}><dt>{t(name)}</dt><dd>{text(policy[name] ?? record(floors)[name] ?? record(caps)[name]) || "—"}</dd></div>)}</dl>}
      {key === "rewarded" && <dl className="rr-pairs">{["shop_bonus", "daily_bonus"].map(name => <div key={name}><dt>{t(name)}</dt>
        <dd>{text(limits[name] ?? "—")} {t("perDay")} · {rewards ? text(record(record(rewards)[name]).amount) + " SC" : t("unavailable")}</dd></div>)}</dl>}
    </section>;
  })}</div>;
}

function Guardrails({ t }: { t: Localize }) {
  return <section className="rr-card"><h3><ShieldCheck size={16} aria-hidden="true"/> {t("adGuardrails")}</h3>
    <ul className="rr-list">{["guardRemoveAds", "guardConsent", "guardCompetitive", "guardSsv"].map(key => <li key={key}>{t(key)}</li>)}</ul></section>;
}

export function Advertisements(props: ManagementProps) {
  const {t, allowed, permissions} = props;
  const historyAllowed = canRead(props, "/config/{domain}");
  const metricsAllowed = canRead(props, "/ads/metrics");
  const economyAllowed = canRead(props, "/economy");
  const playerHistoryAllowed = canRead(props,"/players/{id}/{section}") && permissions.includes("purchases.read");
  const writable = allowed(operation("/config/{domain}/drafts","POST")) && permissions.includes("liveconfig.ads.write");
  const history = useResource("/config/ads", historyAllowed);
  const [range] = useState(() => { const to = new Date(); return {to: to.toISOString(), from: new Date(to.getTime() - 7 * 86_400_000).toISOString()}; });
  const metrics = useResource(`/ads/metrics?from=${range.from}&to=${range.to}`, metricsAllowed);
  const economy = useResource("/economy", economyAllowed);
  const [tab, setTab] = useState("overview");
  const [selected, setSelected] = useState("");
  const [editor, setEditor] = useState<"" | "edit" | "stop">("");
  const data = record(history.data);
  const versions = records(data.items);
  const published = versions.find(row => row.status === "PUBLISHED");
  const policy = record(published?.payload);
  const active = versions.find(row => text(row.version) === selected);
  const summary = record(metrics.data);
  const rewarded = records(record(summary.rewarded).items);
  const total = (status?: string) => metrics.data === undefined ? null : rewarded.filter(row => !status || row.status === status).reduce((n, row) => n + Number(row.count ?? 0), 0);
  const rewards = economy.data === undefined ? undefined : record(record(record(economy.data).rewarded_ads).rules);
  const choose = (row: unknown) => { setSelected(text(record(row).version)); };
  const tabs = ([["overview", LayoutDashboard, metricsAllowed || historyAllowed], ["placements", PanelTop, historyAllowed], ["rewardedAdsTab", Gift, metricsAllowed || playerHistoryAllowed],
    ["policyConfiguration", Settings, historyAllowed], ["versionHistory", History, historyAllowed]] as const).filter(([, , ok]) => ok);
  if (!tabs.length) return <p>{t("noAccess")}</p>;
  const versionsKpis = <KpiRow>
    <Kpi icon={History} label="publishedVersion" value={published ? "v" + text(published.version) : history.data === undefined ? null : t("none")} t={t}/>
    <Kpi icon={Server} label="effectiveApiVersion" value={metrics.data === undefined ? null : "v" + (text(record(summary.policy).version) || "0")} t={t}/>
    <Kpi icon={Smartphone} label="deviceVersion" value={null} note="deviceVersionNote" t={t}/>
  </KpiRow>;
  return <div className="rr-overview">
    <Tabs label="ads" tabs={tabs.map(([key, icon]) => [key, icon])} value={tab} onChange={setTab} t={t}/>
    {historyAllowed && tab !== "rewardedAdsTab" && <QueryState query={history} t={t} title="adPolicyUnavailable"/>}
    {tab === "overview" && <>
      {metricsAllowed && <QueryState query={metrics} t={t} title="adMetricsUnavailable"/>}
      <KpiRow>
        <Kpi icon={BadgeCheck} label="verifiedRewards" value={total("GRANTED")} note="last7Days" t={t}/>
        <Kpi icon={PlayCircle} label="rewardCallbacks" value={total()} note="last7Days" t={t}/>
        <Kpi icon={AlertTriangle} label="failedCallbacks" value={null} note="ssvFailuresNotExposed" t={t}/>
        <Kpi icon={ShieldCheck} label="ssvStatus" value={metrics.data === undefined ? null : t(text(record(summary.rewarded).status) || "unavailable")} t={t}/>
      </KpiRow>
      {versionsKpis}
      {metrics.data !== undefined && <Metrics t={t} rows={["requests", "impressions", "failures", "revenue"].map(label => ({label, value: null, status: text(record(summary[label]).status) || "unavailable"}))}/>}
      {writable && published && <div className="toolbar">
        <Button className="danger" onClick={() => setEditor("stop")}><OctagonX size={16} aria-hidden="true"/> {t("emergencyAdStop")}</Button></div>}
      <Guardrails t={t}/>
    </>}
    {tab === "placements" && history.data !== undefined && <>
      <PlacementCards policy={policy} rewards={rewards} t={t}/>
      {writable && <div className="toolbar"><Button className="primary" onClick={() => setEditor("edit")}><Settings size={16} aria-hidden="true"/> {t("editAdPolicy")}</Button></div>}
    </>}
    {tab === "rewardedAdsTab" && <>
      {metricsAllowed && <QueryState query={metrics} t={t} title="adMetricsUnavailable"/>}
      {metrics.data !== undefined && <section className="rr-card"><h3>{t("ssvMetrics")}</h3>
        <p className="rr-note">{t("source")}: {text(record(summary.rewarded).source) || "—"}</p>
        <DataTable items={rewarded.map(row => ({...row, status: <Status value={text(row.status)} t={t}/>}))} columns={["reward_type","placement","status","count","sc"]} t={t}/>
        <p className="rr-note">{t("ssvLimits")}</p></section>}
      {playerHistoryAllowed && <section className="rr-card">
        <h3>{t("playerRewardHistory")}</h3>
        <p className="rr-note">{t("playerRewardHistoryNote")}</p>
        <ReadOperation op={operation("/players/{id}/{section}")} params={{section:"purchases"}} auto={false} t={key=>t(key === "id" ? "player_id" : key)}>
          {payload => <DataTable items={records(record(payload).rewarded_ads)}
            columns={["rewardType","placementId","status","rewardAmount","createdAt","grantedAt"]} t={t}/>}
        </ReadOperation>
      </section>}
    </>}
    {tab === "policyConfiguration" && history.data !== undefined && <>
      {versionsKpis}
      <p className="rr-note">{t("mobileApply")}</p>
      <p>{t("min_client_version")} <strong>{published ? text(published.minClientVersion) || "—" : "—"}</strong></p>
      <details className="rr-card"><summary>{t("policyPayload")}</summary><Display value={published?.payload} t={t}/></details>
      {writable ? <div className="toolbar">
        <Button className="primary" onClick={() => setEditor("edit")}><Settings size={16} aria-hidden="true"/> {t("editAdPolicy")}</Button>
        {published && <Button className="danger" onClick={() => setEditor("stop")}><OctagonX size={16} aria-hidden="true"/> {t("emergencyAdStop")}</Button>}
      </div> : <p className="rr-note">{t("adReadOnly")}</p>}
    </>}
    {tab === "versionHistory" && history.data !== undefined && <section className="rr-card">
      <DataTable items={versions.map(row => ({...row, status: <Status value={text(row.status)} t={t}/>}))} columns={["version","status","minClientVersion","publishedAt","note"]}
        onOpen={row => { choose(row); setEditor(""); }} t={t}/>
    </section>}
    {(editor || active) && history.data !== undefined && <Drawer title={t(editor === "stop" ? "emergencyAdStop" : editor === "edit" ? "editAdPolicy" : "version")}
      onClose={() => { setEditor(""); setSelected(""); }} t={t}>
      {editor === "stop" && <p className="rr-load-error" role="note">{t("adStopWarning")}</p>}
      {editor && !active && <PolicyDraft key={editor} policy={editor === "stop" ? {} : policy} minimum={text(published?.minClientVersion)} t={t}
        emergency={editor === "stop"} onSaved={choose}/>}
      {active && <VersionDetail key={selected} row={active} current={data.current_version} t={t} writable={writable}/>}
    </Drawer>}
  </div>;
}
