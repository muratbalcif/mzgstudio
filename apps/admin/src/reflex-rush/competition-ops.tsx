import { useState } from "react";
import { Button } from "@mzg/ui";
import { record, records, text } from "./client";
import { CompetitionPolicy } from "./competition-policy";
import { CountChart, Metrics, QueryState, canRead, useResource, type ManagementProps } from "./management";
import { DataTable, Display, MutationForm, ReadOperation, operation } from "./operation";

export const percent = (value:unknown) => typeof value === "number" ? `${(value*100).toFixed(1)}%` : null;

export function Bots(props:ManagementProps) {
  const {t,allowed} = props;
  const readable = canRead(props,"/bots");
  const summary = useResource("/bots",readable);
  const dashboard = useResource("/dashboard",readable && canRead(props,"/dashboard"));
  const [tab,setTab] = useState("list");
  const [filter,setFilter] = useState("");
  const [selected,setSelected] = useState("");
  const detail = useResource("/bots/"+selected,readable && !!selected);
  const overview = record(summary.data);
  const bot = record(detail.data);
  const status = operation("/bots/{id}/status","POST");
  if (!readable) return <p>{t("noAccess")}</p>;
  return <div className="rr-overview">
    <p className="rr-note">{t("syntheticNote")}</p>
    <QueryState query={summary} t={t}/>
    {summary.data !== undefined && <Metrics t={t} rows={[
      {label:"realPlayers",value:record(record(record(dashboard.data).players).total).value},
      {label:"syntheticAccounts",value:overview.total},
      {label:"activeBotAccounts",value:overview.active},
      {label:"target",value:overview.target,status:"backendVersion"},
    ]}/>}
    <nav className="toolbar rr-tabs" aria-label={t("bots")}>{["list","population"].map(key=>
      <Button key={key} aria-pressed={key===tab} onClick={()=>setTab(key)}>{t(key==="list"?"syntheticAccounts":"populationPolicy")}</Button>)}</nav>
    {tab==="list" && <section className="rr-card">
      <div className="rr-filter-row"><input type="search" aria-label={t("searchBotPage")} placeholder={t("searchBotPage")}
        value={filter} onChange={event=>setFilter(event.target.value)}/></div>
      <ReadOperation op={operation("/bots/list")} t={t}>{response=><DataTable t={t}
        items={records(record(response).items).filter(row=>[row.username,row.publicCode,row.id].some(value=>
          text(value).toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase())))
          .map(row=>({...row,status:row.retiredAt?"RETIRED":row.active?"ACTIVE":"INACTIVE",synthetic:t("syntheticAccounts")}))}
        columns={["username","publicCode","synthetic","skillLevel","regionCode","status"]} onOpen={row=>setSelected(text(row.id))}/>}</ReadOperation>
    </section>}
    {tab==="population" && <CompetitionPolicy {...props} domain="bots"/>}
    {selected && <div className="rr-drawer" role="dialog" aria-modal="false" aria-label={t("botDetail")}
      onKeyDown={event=>event.key==="Escape" && setSelected("")}>
      <div className="toolbar"><strong>{t("botDetail")}</strong><Button onClick={()=>setSelected("")}>{t("back")}</Button></div>
      <QueryState query={detail} t={t}/>
      {detail.data !== undefined && <>
        <Display value={Object.fromEntries(Object.entries(bot).filter(([key])=>key!=="scores"))} t={t}/>
        <DataTable items={records(bot.scores)} columns={["partition","periodKind","score","personalBest","updatedAt"]} t={t}/>
        {allowed(status) && !bot.retiredAt && <MutationForm key={selected+String(bot.active)} op={status}
          title={t(bot.active?"deactivateBot":"activateBot")} params={{id:selected}}
          override={{reason:{required:true,minLength:3,maxLength:500}}}
          extraFields={{render:null,parse:()=>({status:bot.active?"INACTIVE":"ACTIVE"})}} t={t}/>}
      </>}
    </div>}
  </div>;
}

export function Matchmaking(props:ManagementProps) {
  const {t} = props;
  const canView = canRead(props,"/matchmaking/metrics");
  const canConfig = canRead(props,"/config/{domain}");
  const tabs = [["overview",canView],["configuration",canConfig],["matchHistory",canView]].filter(([,ok])=>ok).map(([key])=>key as string);
  const [tab,setTab] = useState(tabs[0] ?? "");
  const policy = useResource("/config/ai",canConfig && tab==="overview");
  const metrics = useResource("/matchmaking/metrics",canView && tab!=="configuration");
  const data = record(metrics.data);
  const rows = records(data.matches);
  const total = (kind:string) => rows.some(row=>row.kind===kind) ? rows.filter(row=>row.kind===kind).reduce((sum,row)=>sum+Number(record(row._count)._all),0) : null;
  const published = record(records(record(policy.data).items).find(row=>row.status==="PUBLISHED")?.payload);
  return <div className="rr-overview">
    <p className="rr-note rr-locked">🔒 {t("aiRpDisabled")}</p>
    {!tabs.length ? <p>{t("noAccess")}</p> : <nav className="toolbar rr-tabs" aria-label={t("matchmaking")}>{tabs.map(key=>
      <Button key={key} aria-pressed={key===tab} onClick={()=>setTab(key)}>{t(key)}</Button>)}</nav>}
    {tab==="overview" && <>
      <QueryState query={metrics} t={t}/>
      {metrics.data!==undefined && <>
        <Metrics t={t} rows={[
          {label:"realMatches",value:total("REAL")},{label:"aiMatches",value:total("BOT")},
          {label:"averageSearch",value:typeof data.average_matched_search_ms==="number"?Math.round(data.average_matched_search_ms):null},
          {label:"fallbackRate",value:percent(data.ai_fallback_rate)},
        ]}/>
        <p className="rr-note">{t("fallbackScope")}</p>
        <section className="rr-card"><h3>{t("difficultyDistribution")}</h3>
          <CountChart rows={rows.filter(row=>row.kind==="BOT").map(row=>({label:row.botDifficulty,count:record(row._count)._all}))}
            label="difficultyDistribution" t={t}/></section>
      </>}
      {canConfig && <section className="rr-card"><h3>{t("currentSettings")}</h3><QueryState query={policy} t={t}/>
        {policy.data!==undefined && (Object.keys(published).length ? <dl className="rr-rows">
          {["timeout_seconds","fallback_seconds","rounds","adaptive_difficulty","fallback","default_difficulty"].filter(key=>key in published).map(key=>
            <div key={key}><dt>{t(key)}</dt><dd><Display value={published[key]} t={t}/></dd></div>)}</dl> :
          <p className="empty">{t("noPublishedPolicy")}</p>)}</section>}
    </>}
    {tab==="configuration" && <CompetitionPolicy {...props} domain="ai"/>}
    {tab==="matchHistory" && <section className="rr-card"><h3>{t("ticketStates")}</h3>
      <QueryState query={metrics} t={t}/>
      {metrics.data!==undefined && <DataTable items={records(data.tickets).map(row=>({status:row.state,count:record(row._count)._all}))}
        columns={["status","count"]} t={t}/>}
      <p className="rr-note">{t("noMatchHistoryApi")}</p></section>}
  </div>;
}
