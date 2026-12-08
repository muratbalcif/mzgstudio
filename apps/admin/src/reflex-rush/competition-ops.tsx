import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { BarChart3, Bot, Clock, Gamepad2, History, Lock, Percent, Settings, Shuffle, Target, Timer, Users, UserCheck } from "lucide-react";
import { Button } from "@mzg/ui";
import { call, record, records, text, type Data } from "./client";
import { CompetitionPolicy } from "./competition-policy";
import { CountChart, QueryState, canRead, useResource, type ManagementProps } from "./management";
import { Drawer, Kpi, KpiRow, LoadError, Pager, Skeleton, Status, Tabs } from "./kit";
import { DataTable, Display, MutationForm, istanbulInput, operation } from "./operation";

export const percent = (value:unknown) => typeof value === "number" ? `${(value*100).toFixed(1)}%` : null;
const botStatus = (row:Data) => row.retiredAt ? "RETIRED" : row.active ? "ACTIVE" : "INACTIVE";

export function Bots(props:ManagementProps) {
  const {t,allowed} = props;
  const readable = canRead(props,"/bots");
  const summary = useResource("/bots",readable);
  const dashboard = useResource("/dashboard",readable && canRead(props,"/dashboard"));
  const listable = readable && canRead(props,"/bots/list");
  const pages = useInfiniteQuery({
    queryKey:["rr","/bots/list"],enabled:listable,initialPageParam:"",
    queryFn:({pageParam})=>call("/bots/list?limit=100"+(pageParam?"&cursor="+encodeURIComponent(pageParam):"")),
    getNextPageParam:page=>text(record(page).next_cursor)||undefined,
  });
  const [tab,setTab] = useState("syntheticAccounts");
  const [filter,setFilter] = useState("");
  const [page,setPage] = useState(0);
  const [size,setSize] = useState(25);
  const [selected,setSelected] = useState("");
  const detail = useResource("/bots/"+selected,readable && !!selected);
  const overview = record(summary.data);
  const bot = record(detail.data);
  const status = operation("/bots/{id}/status","POST");
  if (!readable) return <p>{t("noAccess")}</p>;
  const needle = filter.trim().toLocaleLowerCase();
  const rows = (pages.data?.pages.flatMap(item=>records(record(item).items)) ?? [])
    .filter(row=>!needle || [row.username,row.publicCode,row.id].some(value=>text(value).toLocaleLowerCase().includes(needle)));
  const shown = rows.slice(page*size,(page+1)*size);
  const goTo = (next:number) => {
    if ((next+1)*size>rows.length && pages.hasNextPage) void pages.fetchNextPage();
    setPage(next);
  };
  const realPlayers = record(record(record(dashboard.data).players).total).value;
  return <div className="rr-overview">
    <p className="rr-banner rr-banner-info"><Bot size={18} aria-hidden="true"/> {t("syntheticNote")}</p>
    <QueryState query={summary} t={t} title="botsUnavailable"/>
    {summary.data !== undefined && <KpiRow>
      <Kpi icon={Users} label="realPlayers" value={dashboard.error ? null : realPlayers} t={t}/>
      <Kpi icon={Bot} label="syntheticAccounts" value={overview.total} note="syntheticOnly" t={t}/>
      <Kpi icon={UserCheck} label="activeBotAccounts" value={overview.active} t={t}/>
      <Kpi icon={Target} label="populationTarget" value={overview.target} t={t}/>
    </KpiRow>}
    <Tabs label="bots" tabs={[["syntheticAccounts",Bot],["populationPolicy",Settings]]} value={tab} onChange={setTab} t={t}/>
    {tab==="syntheticAccounts" && listable && <section className="rr-card">
      <div className="rr-filter-row"><input type="search" aria-label={t("searchBotPage")} placeholder={t("searchBotPage")}
        value={filter} onChange={event=>{setFilter(event.target.value);setPage(0);}}/></div>
      {pages.error ? <LoadError error={pages.error} title="botsUnavailable" onRetry={()=>void pages.refetch()} t={t}/> :
        pages.isPending ? <Skeleton rows={6}/> : <>
          <DataTable t={t} columns={["username","publicCode","type","skillLevel","regionCode","status"]} onOpen={row=>setSelected(text(row.id))}
            items={shown.map(row=>({...row,type:<span className="rr-badge rr-synthetic">{t("synthetic")}</span>,
              skillLevel:t(text(row.skillLevel)),status:<Status value={botStatus(row)} t={t}/>}))}/>
          <Pager page={page} size={size} total={rows.length} more={pages.hasNextPage} onPage={goTo}
            onSize={value=>{setSize(value);setPage(0);}} t={t}/>
        </>}
    </section>}
    {tab==="populationPolicy" && <>
      {summary.data !== undefined && <section className="rr-card"><h3>{t("currentSettings")}</h3>
        <dl className="rr-rows">
          {(["target","leaderboard_target","update_interval_minutes"] as const).map(key=>
            <div key={key}><dt>{t(key)}</dt><dd>{text(overview[key]) || "—"}</dd></div>)}
          {Object.entries(record(overview.flags)).map(([key,value])=>
            <div key={key}><dt>{t(key)}</dt><dd><Status value={value?"ENABLED":"DISABLED"} t={t}/></dd></div>)}
        </dl></section>}
      <CompetitionPolicy {...props} domain="bots"/>
    </>}
    {selected && <Drawer title={t("botDetail")} onClose={()=>setSelected("")} t={t}>
      <QueryState query={detail} t={t}/>
      {detail.data !== undefined && <>
        <dl className="rr-rows">
          {(["username","publicCode","skillLevel","regionCode"] as const).map(key=>
            <div key={key}><dt>{t(key)}</dt><dd>{key==="skillLevel" ? t(text(bot[key])) : text(bot[key]) || "—"}</dd></div>)}
          <div><dt>{t("status")}</dt><dd><Status value={botStatus(bot)} t={t}/></dd></div>
          <div><dt>{t("type")}</dt><dd><span className="rr-badge rr-synthetic">{t("synthetic")}</span></dd></div>
        </dl>
        <p className="rr-note">{t("botExclusions")}</p>
        <h4>{t("scores")}</h4>
        <DataTable items={records(bot.scores).map(row=>({...row,updatedAt:istanbulInput(row.updatedAt).replace("T"," ")}))}
          columns={["partition","periodKind","score","personalBest","updatedAt"]} t={t}/>
        <details className="rr-card"><summary>{t("technical")}</summary>
          <Display value={Object.fromEntries(Object.entries(bot).filter(([key])=>key!=="scores"))} t={t}/></details>
        {allowed(status) && !bot.retiredAt && <MutationForm key={selected+String(bot.active)} op={status}
          title={t(bot.active?"deactivateBot":"activateBot")} params={{id:selected}}
          override={{reason:{required:true,minLength:3,maxLength:500}}}
          extraFields={{render:null,parse:()=>({status:bot.active?"INACTIVE":"ACTIVE"})}} t={t}/>}
      </>}
    </Drawer>}
  </div>;
}

const policyRows = [["timeout_seconds",Timer],["fallback_seconds",Shuffle],["rounds",Gamepad2],["adaptive_difficulty",BarChart3],
  ["fallback",Bot],["default_difficulty",Target]] as const;

export function Matchmaking(props:ManagementProps) {
  const {t} = props;
  const canView = canRead(props,"/matchmaking/metrics");
  const canConfig = canRead(props,"/config/{domain}");
  const tabs = ([["overview",BarChart3,canView],["configuration",Settings,canConfig],["matchHistory",History,canView]] as const).filter(([,,ok])=>ok);
  const [tab,setTab] = useState<string>(tabs[0]?.[0] ?? "");
  const policy = useResource("/config/ai",canConfig && tab==="overview");
  const metrics = useResource("/matchmaking/metrics",canView && tab!=="configuration");
  const data = record(metrics.data);
  const rows = records(data.matches);
  const total = (kind:string) => metrics.data===undefined ? null :
    rows.filter(row=>row.kind===kind).reduce((sum,row)=>sum+Number(record(row._count)._all),0);
  const published = records(record(policy.data).items).find(row=>row.status==="PUBLISHED");
  const payload = record(published?.payload);
  return <div className="rr-overview">
    <p className="rr-banner rr-banner-lock"><Lock size={18} aria-hidden="true"/> <span><strong>{t("aiRpDisabled")}</strong> {t("aiRpImmutable")}</span></p>
    {!tabs.length ? <p>{t("noAccess")}</p> : <Tabs label="matchmaking" tabs={tabs.map(([key,icon])=>[key,icon])} value={tab} onChange={setTab} t={t}/>}
    {tab==="overview" && <>
      <KpiRow>
        <Kpi icon={Users} label="realMatches" value={total("REAL")} t={t}/>
        <Kpi icon={Bot} label="aiMatches" value={total("BOT")} t={t}/>
        <Kpi icon={Clock} label="averageSearch" value={typeof data.average_matched_search_ms==="number" ? `${(data.average_matched_search_ms/1000).toFixed(1)} s` : null} t={t}/>
        <Kpi icon={Percent} label="fallbackRate" value={percent(data.ai_fallback_rate)} t={t}/>
      </KpiRow>
      <QueryState query={metrics} t={t} title="matchmakingUnavailable"/>
      <div className="rr-split">
        {canConfig && <section className="rr-card"><h3>{t("runtimePolicy")} {published && <small>v{text(published.version)}</small>}</h3>
          <QueryState query={policy} t={t} title="configUnavailable"/>
          {policy.data!==undefined && (published ? <ul className="rr-policy">{policyRows.map(([key,Icon])=>
            <li key={key}><Icon size={16} aria-hidden="true"/><span>{t(key)}</span>
              <strong>{key in payload ? <Display value={payload[key]} t={t}/> : t("environmentDefault")}</strong></li>)}</ul> :
            <p className="empty">{t("noPublishedPolicy")}</p>)}</section>}
        {metrics.data!==undefined && <section className="rr-card"><h3>{t("difficultyDistribution")}</h3>
          <CountChart rows={rows.filter(row=>row.kind==="BOT").map(row=>({label:row.botDifficulty,count:record(row._count)._all}))}
            label="difficultyDistribution" t={t}/>
          <p className="rr-note">{t("fallbackScope")}</p></section>}
      </div>
    </>}
    {tab==="configuration" && <CompetitionPolicy {...props} domain="ai"/>}
    {tab==="matchHistory" && <section className="rr-card"><h3>{t("ticketStates")}</h3>
      <QueryState query={metrics} t={t} title="matchmakingUnavailable"/>
      {metrics.data!==undefined && <DataTable items={records(data.tickets).map(row=>({status:row.state,count:record(row._count)._all}))}
        columns={["status","count"]} t={t}/>}
      <p className="rr-note">{t("noMatchHistoryApi")}</p>
      {canConfig && <Button onClick={()=>setTab("configuration")}>{t("publishingHistory")}</Button>}</section>}
  </div>;
}
