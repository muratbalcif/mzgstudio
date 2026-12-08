import { useState } from "react";
import { schemas, type Field } from "@mzg/shared/reflex-rush";
import { record, records, text, type Data } from "./client";
import { CountChart, Metrics, QueryState, canRead, useResource, type ManagementProps } from "./management";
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

export function Advertisements(props: ManagementProps) {
  const {t, allowed, permissions} = props;
  const historyAllowed = canRead(props, "/config/{domain}");
  const metricsAllowed = canRead(props, "/ads/metrics");
  const playerHistoryAllowed = canRead(props,"/players/{id}/{section}") && permissions.includes("purchases.read");
  const writable = allowed(operation("/config/{domain}/drafts","POST")) && permissions.includes("liveconfig.ads.write");
  const history = useResource("/config/ads", historyAllowed);
  const [selected, setSelected] = useState("");
  const data = record(history.data);
  const versions = records(data.items);
  const published = versions.find(row => row.status === "PUBLISHED");
  const active = versions.find(row => text(row.version) === selected);
  const choose = (row: unknown) => setSelected(text(record(row).version));
  if (!historyAllowed && !metricsAllowed && !playerHistoryAllowed) return <p>{t("noAccess")}</p>;
  return <>
    <p className="rr-note">{t("mobileApply")}</p>
    {historyAllowed && <section className="rr-subpanel">
      <h3>{t("adPolicy")}</h3>
      <QueryState query={history} t={t}/>
      {history.data !== undefined && <>
        <Metrics t={t} rows={[
          {label:"publishedVersion",value:published?.version ?? data.current_version},
          {label:"backendVersion",value:data.current_version},
          {label:"deviceVersion",value:null},
        ]}/>
        <p>{t("min_client_version")} <strong>{published ? text(published.minClientVersion) || "—" : "—"}</strong></p>
        {writable && <div className="rr-commands">
          <PolicyDraft key={text(published?.version)} policy={record(published?.payload)} minimum={text(published?.minClientVersion)} t={t} emergency={false} onSaved={choose}/>
          <PolicyDraft policy={{}} minimum="" t={t} emergency onSaved={choose}/>
        </div>}
        <h4>{t("versionHistory")}</h4>
        <DataTable items={versions} columns={["version","status","minClientVersion","publishedAt","note"]} onOpen={choose} t={t}/>
        {active && <VersionDetail key={selected} row={active} current={data.current_version} t={t} writable={writable}/>}
      </>}
    </section>}
    {metricsAllowed && <section className="rr-subpanel">
      <h3>{t("ssvMetrics")}</h3>
      <ReadOperation op={operation("/ads/metrics")} t={t}>{response => {
        const summary = record(response);
        const groups = records(record(summary.rewarded).items);
        const counts = Object.entries(groups.reduce<Record<string,number>>((result,row) => {
          const status = text(row.status);
          result[status] = (result[status] ?? 0) + Number(row.count);
          return result;
        },{})).map(([label,count]) => ({label,count}));
        return <>
          <p>{t("respondingApiVersion")} <strong>{text(record(summary.policy).version) || "—"}</strong></p>
          <CountChart rows={counts} label="ssvMetrics" t={t}/>
          <DataTable items={groups} columns={["reward_type","placement","status","count","sc"]} t={t}/>
          <Metrics rows={["requests","impressions","revenue","ecpm","fillRate","ssvFailures","duplicateCallbacks"].map(label => ({label,value:null}))} t={t}/>
          <p className="rr-note">{t("ssvLimits")}</p>
        </>;
      }}</ReadOperation>
    </section>}
    {playerHistoryAllowed && <section className="rr-subpanel">
      <h3>{t("playerRewardHistory")}</h3>
      <p className="rr-note">{t("playerRewardHistoryNote")}</p>
      <ReadOperation op={operation("/players/{id}/{section}")} params={{section:"purchases"}} auto={false} t={key=>t(key === "id" ? "player_id" : key)}>
        {payload => <DataTable items={records(record(payload).rewarded_ads)}
          columns={["rewardType","placementId","status","rewardAmount","createdAt","grantedAt"]} t={t}/>}
      </ReadOperation>
    </section>}
  </>;
}
