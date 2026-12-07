import { useState } from "react";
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
  const [filter,setFilter] = useState("");
  const [selected,setSelected] = useState("");
  const detail = useResource("/bots/"+selected,readable && !!selected);
  const overview = record(summary.data);
  const bot = record(detail.data);
  const status = operation("/bots/{id}/status","POST");
  if (!readable) return <p>{t("noAccess")}</p>;
  return <>
    <p className="rr-note">{t("syntheticNote")}</p>
    <QueryState query={summary} t={t}/>
    {canRead(props,"/dashboard") && <QueryState query={dashboard} t={t}/>}
    {summary.data !== undefined && <Metrics t={t} rows={[
      {label:"realPlayers",value:record(record(record(dashboard.data).players).total).value},
      {label:"syntheticAccounts",value:overview.total},
      {label:"activeBotAccounts",value:overview.active},
      {label:"target",value:overview.target,status:"backendVersion"},
    ]}/>}
    <section className="rr-subpanel">
      <h3>{t("syntheticAccounts")}</h3>
      <label>{t("searchBotPage")}<input type="search" value={filter} onChange={event=>setFilter(event.target.value)}/></label>
      <ReadOperation op={operation("/bots/list")} t={t}>{response=><DataTable t={t}
        items={records(record(response).items).filter(row=>[row.username,row.publicCode,row.id].some(value=>
          text(value).toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase())))
          .map(row=>({...row,status:row.retiredAt?"RETIRED":row.active?"ACTIVE":"INACTIVE",synthetic:t("syntheticAccounts")}))}
        columns={["username","publicCode","synthetic","skillLevel","regionCode","status"]} onOpen={row=>setSelected(text(row.id))}/>}</ReadOperation>
    </section>
    {selected && <section className="rr-subpanel">
      <h3>{t("botDetail")}</h3>
      <QueryState query={detail} t={t}/>
      {detail.data !== undefined && <>
        <strong>{t("syntheticAccounts")}</strong>
        <Display value={Object.fromEntries(Object.entries(bot).filter(([key])=>key!=="scores"))} t={t}/>
        <DataTable items={records(bot.scores)} columns={["partition","periodKind","score","personalBest","updatedAt"]} t={t}/>
        {allowed(status) && !bot.retiredAt && <MutationForm key={selected+String(bot.active)} op={status}
          title={t(bot.active?"deactivateBot":"activateBot")} params={{id:selected}}
          override={{reason:{required:true,minLength:3,maxLength:500}}}
          extraFields={{render:null,parse:()=>({status:bot.active?"INACTIVE":"ACTIVE"})}} t={t}/>}
      </>}
    </section>}
    <CompetitionPolicy {...props} domain="bots"/>
  </>;
}

export function Matchmaking(props:ManagementProps) {
  const {t} = props;
  const canView = canRead(props,"/matchmaking/metrics");
  return <>
    <p className="rr-note">{t("aiRpDisabled")}</p>
    {canView && <section className="rr-subpanel">
      <h3>{t("matchmakingMetrics")}</h3>
      <ReadOperation op={operation("/matchmaking/metrics")} t={t}>{response=>{
        const data = record(response);
        const rows = records(data.matches);
        const total = (kind:string) => rows.filter(row=>row.kind===kind).reduce((sum,row)=>sum+Number(record(row._count)._all),0);
        return <>
          <Metrics t={t} rows={[
            {label:"realMatches",value:total("REAL")},{label:"aiMatches",value:total("BOT")},
            {label:"fallbackRate",value:percent(data.ai_fallback_rate)},
            {label:"averageSearch",value:typeof data.average_matched_search_ms==="number"?Math.round(data.average_matched_search_ms):null},
          ]}/>
          <p className="rr-note">{t("fallbackScope")}</p>
          <CountChart rows={rows.filter(row=>row.kind==="BOT").map(row=>({label:row.botDifficulty,count:record(row._count)._all}))}
            label="difficultyDistribution" t={t}/>
          <DataTable items={records(data.tickets).map(row=>({status:row.state,count:record(row._count)._all}))}
            columns={["status","count"]} t={t}/>
        </>;
      }}</ReadOperation>
    </section>}
    <CompetitionPolicy {...props} domain="ai"/>
  </>;
}
