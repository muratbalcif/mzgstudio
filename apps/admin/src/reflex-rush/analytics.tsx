import { useState, type FormEvent, type ReactNode } from "react";
import { Activity, Bell, Bot, Coins, Filter, Gamepad2, LayoutDashboard, Timer, UserCheck, Users, type LucideIcon } from "lucide-react";
import { Button } from "@mzg/ui";
import { Drawer, Kpi, KpiRow, Tabs } from "./kit";
import { exportAggregate, EXPORT_LIMIT } from "./analytics-export";
import { record, records, text, type Data } from "./client";
import { percent } from "./competition-ops";
import { CountChart, Metrics, QueryState, canRead, useResource, type ManagementProps } from "./management";
import { DataTable, Display, Fields, fieldValues, operation, type Localize } from "./operation";
import { reflexRushHref } from "./navigation";

const DAY = 86400000;
const overviewPath = "/analytics/overview";
const gamePath = "/analytics/minigames";
type Tab = "executive"|"activity"|"cohorts"|"onboarding"|"gameModes"|"minigames"|"economy"|"commerce"|"socialMatchmaking"|"notifications"|"technicalHealth";
const groups: [string, LucideIcon, Tab[]][] = [
  ["overview", LayoutDashboard, ["executive"]], ["playersGroup", Users, ["activity","cohorts","onboarding"]],
  ["engagement", Bell, ["notifications","socialMatchmaking"]], ["gameplay", Gamepad2, ["gameModes","minigames"]],
  ["monetization", Coins, ["economy","commerce"]], ["technical", Activity, ["technicalHealth"]],
];
const horizons = [1,3,7,14,30];
const fields = operation(overviewPath).query;
const filterFields = Object.fromEntries(Object.entries(fields).filter(([key])=>key!=="from" && key!=="to"));
const tableCols = ["game","plays","success_rate","timeout_rate","abandonment_rate","p50","p95","repetition_rate"];
const metricValue = (metric:unknown)=>record(metric).value;
const count = (metric:unknown)=>record(record(metric)._count)._all;
const formatRow = (row:Data) => Object.fromEntries(Object.entries(row).map(([key,value])=>[key,
  key.endsWith("_rate") || key==="selection_frequency" ? percent(value) : value]));

function defaultWindow() {
  const to = new Date().toISOString().slice(0,10);
  return {from:new Date(Date.parse(to)-7*DAY).toISOString().slice(0,10),to};
}

function rangeSearch(from:string,to:string, filters:Data) {
  const params = new URLSearchParams({from:new Date(from).toISOString(),to:new Date(to).toISOString()});
  for (const [key,value] of Object.entries(filters)) params.set(key,text(value));
  return "?" + params.toString();
}

export function Analytics(props:ManagementProps) {
  const {t,permissions} = props;
  const [tab,setTab] = useState<Tab>("executive");
  const [dates,setDates] = useState(defaultWindow);
  const [filters,setFilters] = useState<Data>({});
  const [compare,setCompare] = useState(false);
  const [invalid,setInvalid] = useState(false);
  const [drawer,setDrawer] = useState(false);
  const readable = canRead(props,overviewPath);
  const technical = canRead(props,"/health");
  const exportAllowed = readable && permissions.includes("analytics.read");
  const from = Date.parse(dates.from);
  const to = Date.parse(dates.to);
  const previous = new Date(from-(to-from)).toISOString();
  const canCompare = compare && Date.parse(previous)>=Date.now()-120*DAY;
  const overview = useResource(overviewPath + rangeSearch(dates.from,dates.to,filters),readable && tab!=="technicalHealth" && tab!=="minigames");
  const past = useResource(overviewPath + rangeSearch(previous,dates.from,filters),readable && canCompare && ["executive","activity"].includes(tab));
  const minigames = useResource(gamePath + rangeSearch(dates.from,dates.to,filters),readable && tab==="minigames");
  const pastMini = useResource(gamePath + rangeSearch(previous,dates.from,filters),readable && canCompare && tab==="minigames");
  const health = useResource("/health",technical && (!readable || tab==="technicalHealth"));
  const unfiltered = !Object.keys(filters).length;
  const social = useResource("/dashboard" + rangeSearch(dates.from,dates.to,{}),
    readable && unfiltered && tab==="socialMatchmaking" && canRead(props,"/dashboard"));
  const result = record(overview.data);
  const previousResult = record(past.data);
  const client = record(result.client_reported);
  const server = record(result.server_verified);
  const active = record(metricValue(client.activity));
  const previousActive = record(metricValue(record(previousResult.client_reported).activity));
  const population = record(metricValue(server.population));
  const sessions = record(metricValue(client.sessions));
  const chosen = technical && !readable ? "technicalHealth" : tab;
  const miniBefore = new Map(records(record(pastMini.data).items).map(row=>[text(row.game),row]));

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = {from:text(form.get("from")),to:text(form.get("to"))};
    const start = Date.parse(next.from), end = Date.parse(next.to);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end<=start || end-start>31*DAY ||
        end>Date.now() || start<Date.now()-120*DAY) return setInvalid(true);
    try {
      setDates(next);
      setCompare(form.has("compare"));
      setInvalid(false);
    } catch { setInvalid(true); }
  }

  if (!readable && !technical) return <p>{t("noAccess")}</p>;
  const visible = groups.map(([key,icon,views]):[string,LucideIcon,Tab[]]=>[key,icon,views.filter(view=>view==="technicalHealth"?technical:readable)])
    .filter(([,,views])=>views.length);
  const group = visible.find(([,,views])=>views.includes(chosen)) ?? visible[0];
  const filterCount = Object.keys(filters).length;
  return <>
    <Tabs label="analyticsViews" tabs={visible.map(([key,icon])=>[key,icon])} value={group[0]}
      onChange={key=>setTab(visible.find(([name])=>name===key)![2][0])} t={t}/>
    {group[2].length>1 && <div className="toolbar rr-subtabs">{group[2].map(view=>
      <Button key={view} aria-pressed={chosen===view} onClick={()=>setTab(view)}>{t(view)}</Button>)}</div>}
    {readable && chosen!=="technicalHealth" && <form className="rr-filter-row rr-analytics-bar" onSubmit={submit}>
      <label>{t("utcFrom")}<input type="date" name="from" required defaultValue={dates.from}/></label>
      <label>{t("utcToExclusive")}<input type="date" name="to" required defaultValue={dates.to}/></label>
      <label className="check"><input type="checkbox" name="compare" defaultChecked={compare}/>{t("comparePrevious")}</label>
      <Button type="submit" className="primary">{t("apply")}</Button>
      <Button type="button" onClick={()=>setDrawer(true)}><Filter size={16} aria-hidden="true"/> {t("filters")}{filterCount ? ` (${filterCount})` : ""}</Button>
    </form>}
    {drawer && <Drawer title={t("filters")} onClose={()=>setDrawer(false)} t={t}>
      <form className="form-grid" onSubmit={event=>{
        event.preventDefault();
        try { setFilters(fieldValues(new FormData(event.currentTarget),filterFields)); setInvalid(false); setDrawer(false); }
        catch { setInvalid(true); }
      }}>
        <Fields fields={filterFields} defaults={filters} t={t}/>
        <div className="toolbar"><Button type="submit" className="primary">{t("apply")}</Button>
          <Button type="button" onClick={()=>{setFilters({});setDrawer(false);}}>{t("clear")}</Button></div>
      </form>
    </Drawer>}
    {invalid && <p role="alert">{t("analyticsRange")}</p>}
    {compare && !canCompare && <p className="rr-note">{t("comparisonUnavailable")}</p>}
    {canCompare && !["executive","activity","minigames","technicalHealth"].includes(chosen) && <p className="rr-note">{t("comparisonScope")}</p>}
    {chosen==="technicalHealth" ? <>
      <h3>{t("technicalHealth")}</h3><QueryState query={health} t={t}/>
      {health.data!==undefined && <Display value={health.data} t={t}/>}
    </> : chosen==="minigames" ? <>
      <QueryState query={minigames} t={t}/>
      {minigames.data!==undefined && <MiniGameAnalytics data={record(minigames.data)} t={t} exportAllowed={exportAllowed}/>}
      {canCompare && <section className="rr-subpanel"><h4>{t("previousPeriod")}</h4><QueryState query={pastMini} t={t}/>
        {pastMini.data!==undefined && <DataTable t={t} columns={["game","plays","priorPlays","p95","priorP95"]}
          items={records(record(minigames.data).items).map(row=>({game:row.game,plays:row.plays,p95:row.p95,
            priorPlays:miniBefore.get(text(row.game))?.plays,priorP95:miniBefore.get(text(row.game))?.p95}))}/>}
      </section>}
    </> : <>
      <QueryState query={overview} t={t}/>
      {overview.data!==undefined && <>
        {chosen==="executive" || chosen==="activity" ? <>
          <p className="rr-note">{t("activityScope")}</p>
          <KpiRow>
            {(["dau","wau","mau"] as const).map(label=><Kpi key={label} icon={UserCheck} label={label} value={active[label] as number|undefined}
              note={typeof active[label]==="number" ? text(record(client.activity).status) || undefined : undefined} t={t}/>)}
            {(["sessions","ended","average_ms"] as const).map(label=><Kpi key={label} icon={Timer} label={label} value={sessions[label] as number|undefined} t={t}/>)}
          </KpiRow>
          {chosen==="executive" && <div className="rr-split">
            <section className="rr-card"><h3>{t("realPlayers")}</h3><KpiRow>
              <Kpi icon={Users} label="real" value={population.real as number|undefined} t={t}/></KpiRow>
              <p className="rr-note">{t("realPlayersNote")}</p></section>
            <section className="rr-card"><h3>{t("botsSeparate")}</h3><KpiRow>
              <Kpi icon={Bot} label="synthetic" value={population.synthetic as number|undefined} t={t}/>
              <Kpi icon={Bot} label="active_synthetic" value={population.active_synthetic as number|undefined} t={t}/></KpiRow>
              <p className="rr-note">{t("botsExcluded")}</p></section>
          </div>}
          {typeof active.dau!=="number" && <p className="rr-note">{t("noActivityTrend")}</p>}
          <ExportTable name="activity" t={t} enabled={exportAllowed} rows={["dau","wau","mau","sessions","ended","average_ms"]
            .map(label=>({metric:label,value:active[label]??sessions[label],status:label in active ? record(client.activity).status :
              sessions[label]==null?"unavailable":"measured"}))} columns={["metric","value","status"]}/>
          {canCompare && <><h4>{t("previousPeriod")}</h4><QueryState query={past} t={t}/>
            {past.data!==undefined && <DataTable items={["dau","wau","mau"].map(metric=>({metric,current:active[metric],
              previous:previousActive[metric],change:typeof active[metric]==="number" && typeof previousActive[metric]==="number"
                ? Number(active[metric])-Number(previousActive[metric]):null}))} t={t}/>}</>}
        </> : chosen==="cohorts" ? <Cohorts data={client.retention} t={t} exportAllowed={exportAllowed}/> :
          chosen==="onboarding" ? <Onboarding data={client.onboarding} t={t} exportAllowed={exportAllowed}/> :
          chosen==="gameModes" ? <><ModeChart metric={client.game_modes} t={t}/><MetricTable metric={client.game_modes} keys={["mode","type","outcome","events","players"]} name="gameModes" t={t} enabled={exportAllowed}/></> :
          chosen==="economy" ? <MetricTable metric={server.economy} keys={["source","kind","transactions","sc"]} name="economy" t={t} enabled={exportAllowed}/> :
          chosen==="commerce" ? <>
            <MetricTable metric={server.purchases} keys={["platform","verified","revoked"]} name="purchaseVerification" t={t} enabled={exportAllowed}/>
            <MetricTable metric={server.ad_rewards} keys={["rewardType","count","rewardAmount"]} name="rewardedAds" t={t} enabled={exportAllowed}
              map={row=>({rewardType:row.rewardType,count:count(row),rewardAmount:record(row._sum).rewardAmount})}/>
            <Metrics t={t} rows={["purchase_conversion","verified_refunds","impressions","adRevenue"].map(label=>({label,value:null}))}/>
            <p className="rr-note">{t("revocationScope")}</p>
          </> : chosen==="socialMatchmaking" ? <>
            <MetricTable metric={server.matchmaking} keys={["kind","botDifficulty","count"]} name="matchmakingMetrics" t={t} enabled={exportAllowed}
              map={row=>({kind:row.kind,botDifficulty:row.botDifficulty,count:count(row)})}/>
            {unfiltered && canRead(props,"/dashboard") && <><QueryState query={social} t={t}/>
              {social.data!==undefined && <Metrics t={t} rows={[{label:"active_duels",value:metricValue(record(record(social.data).games).active_duels)}]}/>}</>}
            <p className="rr-note">{t("socialScope")} <a href={reflexRushHref("matchmaking")}>{t("matchmaking")}</a></p>
          </> : chosen==="notifications" ? <>
            <MetricTable metric={server.notification_events} keys={["event","count"]} name="notificationEvents" t={t} enabled={exportAllowed}
              map={row=>({event:row.event,count:count(row)})}/>
            <Display value={client.notification_engagement} t={t}/><Display value={server.notification_conversion} t={t}/>
            <p className="rr-note">{t("providerScope")}</p>
          </> : null}
      </>}
    </>}
  </>;
}

function ModeChart({metric,t}:{metric:unknown;t:Localize}) {
  const rows = records(record(metric).value);
  const byMode = Object.entries(rows.reduce<Record<string,number>>((all,row)=>{const key=text(row.mode)||"—";all[key]=(all[key]??0)+Number(row.events??0);return all;},{}))
    .map(([label,count])=>({label,count}));
  return byMode.length ? <section className="rr-card"><h3>{t("eventsByMode")}</h3><CountChart rows={byMode} label="eventsByMode" t={t}/></section> : null;
}

function ExportTable({name,rows,columns,t,enabled}:{name:string;rows:Data[];columns:string[];t:Localize;enabled:boolean}) {
  return enabled && rows.some(row=>columns.some(column=>typeof row[column]==="number")) ?
    <Button onClick={()=>exportAggregate(name,rows.slice(0,EXPORT_LIMIT),columns)}>{t("exportCsv")}</Button> : null;
}

function MetricTable({metric,keys,name,t,enabled,map}:{metric:unknown;keys:string[];name:string;t:Localize;enabled:boolean;map?:(row:Data)=>Data}) {
  const value = record(metric);
  const rows = records(value.value).map(row=>map ? map(row) : row);
  return <section className="rr-subpanel"><h3>{t(name)}</h3>
    <p className="rr-note">{t(text(value.status)||"unavailable")} · {text(value.source)}</p>
    <ExportTable name={name} rows={rows} columns={keys} t={t} enabled={enabled}/>
    <DataTable items={rows} columns={keys} t={t}/>
  </section>;
}

function Cohorts({data,t,exportAllowed}:{data:unknown;t:Localize;exportAllowed:boolean}) {
  const wrapper = record(data);
  const rows = records(wrapper.value);
  const days = [...new Set(rows.map(row=>text(row.cohort)))];
  const cells = new Map(rows.map(row=>[`${row.cohort}:${row.day}`,row]));
  return <section className="rr-subpanel"><h3>{t("cohorts")}</h3>
    <p className="rr-note">{t(text(wrapper.status)||"unavailable")} · {t("cohortScope")}</p>
    <ExportTable enabled={exportAllowed} name="cohorts" rows={rows} columns={["cohort","day","size","returned","rate"]} t={t}/>
    {days.length ? <div className="table-scroll"><table><thead><tr><th>{t("cohort")}</th><th>{t("size")}</th>
      {horizons.map(day=><th key={day}>D{day}</th>)}</tr></thead><tbody>{days.map(date=><tr key={date}>
      <th scope="row">{date}</th><td>{text(cells.get(date+":1")?.size)}</td>
      {horizons.map(day=>{
        const row = cells.get(date+":"+day);
        const rate = row?.rate;
        return <td key={day} className="rr-heat" style={typeof rate==="number"?{backgroundColor:`rgba(120, 80, 225, ${0.12+Math.max(0,Math.min(rate,1))*0.68})`}:{}}
          title={rate==null?t("unavailable"):`${row?.returned} / ${row?.size}`}>{percent(rate)??"—"}</td>;
      })}</tr>)}</tbody></table></div> : <p className="empty">{t("noResults")}</p>}
  </section>;
}

function Onboarding({data,t,exportAllowed}:{data:unknown;t:Localize;exportAllowed:boolean}) {
  const wrapper = record(data);
  const value = record(wrapper.value);
  const steps = ["started","tutorial_started","tutorial_completed","first_game_completed","completed"];
  const rows = steps.filter(label=>typeof value[label]==="number").map(label=>({label,count:value[label]}));
  return <section className="rr-subpanel"><h3>{t("onboarding")}</h3>
    <span className="rr-metric-state">{t(text(wrapper.status)||"unavailable")}</span>
    <Metrics rows={[{label:"conversion_rate",value:percent(value.conversion_rate)}]} t={t}/>
    <CountChart rows={rows} label="onboarding" t={t}/>
    <ExportTable enabled={exportAllowed} name="onboarding" rows={rows} columns={["label","count"]} t={t}/>
  </section>;
}

function MiniGameAnalytics({data,t,exportAllowed}:{data:Data;t:Localize;exportAllowed:boolean}) {
  const [sort,setSort] = useState("plays");
  const [query,setQuery] = useState("");
  const [selected,setSelected] = useState("");
  const rows = records(data.items).filter(row=>text(row.game).toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>
    sort==="game" ? text(a.game).localeCompare(text(b.game)) : Number(b[sort]??-1)-Number(a[sort]??-1));
  const item = records(data.items).find(row=>row.game===selected);
  let detail:ReactNode = null;
  if (item) {
    const recommendation = records(item.recommendations);
    detail = <section className="rr-subpanel"><h4>{selected}</h4>
      <Display value={formatRow(Object.fromEntries(Object.entries(item).filter(([key])=>key!=="recommendations")))} t={t}/>
      <DataTable items={records(data.difficulty).filter(row=>row.game===selected)} columns={["difficulty","outcome","plays"]} t={t}/>
      {recommendation.length>0 && <><h4>{t("recommendations")}</h4>
        <p className="rr-note">{t("recommendationScope")}</p>
        <DataTable items={recommendation} columns={["action","based_on"]} t={t}/>
        <a href={reflexRushHref("minigames")+"/draft"}>{t("openGameLiveOps")}</a></>}
    </section>;
  }
  return <><h3>{t("minigames")}</h3><p>{t(text(data.status)||"unavailable")} · {text(data.source)}</p>
    <div className="toolbar">
      <label>{t("search")}<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <label>{t("sortBy")}<select value={sort} onChange={e=>setSort(e.target.value)}>
        {tableCols.map(key=><option key={key} value={key}>{t(key)}</option>)}</select></label>
    </div>
    <section className="rr-card"><h4>{t("topGamesByPlays")}</h4>
      <CountChart rows={[...records(data.items)].sort((a,b)=>Number(b.plays??0)-Number(a.plays??0)).slice(0,10).map(row=>({label:text(row.game),count:Number(row.plays??0)}))} label="topGamesByPlays" t={t}/></section>
    <ExportTable enabled={exportAllowed} name="minigames" rows={rows} columns={tableCols} t={t}/>
    <DataTable items={rows.map(formatRow)} columns={tableCols} t={t} onOpen={row=>setSelected(text(row.game))}/>
    {detail}
  </>;
}
