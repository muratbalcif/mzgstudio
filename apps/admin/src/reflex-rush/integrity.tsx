import { useState } from "react";
import { CheckCircle2, Filter, Gift, PlayCircle, RefreshCw, RotateCw, Search, Shield, ShieldAlert, ShieldCheck, User } from "lucide-react";
import { Button } from "@mzg/ui";
import { Drawer, Kpi, KpiRow, LoadError, Pager, Skeleton, Status, Tabs } from "./kit";
import { record, records, text, type Data } from "./client";
import { canRead, QueryState, useResource, type ManagementProps } from "./management";
import { DataTable, Display, MutationForm, istanbulInput, operation, type Localize } from "./operation";

const signals = "/integrity/signals";
const runs = "/runs";
const reason = {required:true,minLength:3,maxLength:500};

const codes = ["CONFIG_VERSION_MISMATCH","INVALID_EVIDENCE","IMPOSSIBLE_DURATION","ABNORMAL_REACTION","DUPLICATE_SUBMISSION","SCORE_OUTLIER","REPEATED_REJECTIONS"];
const when = (value:unknown)=>value ? istanbulInput(value).replace("T"," ") : "—";
const mode = (partition:unknown)=>text(partition).split(/[:/]/)[0] || "—";
const short = (id:unknown)=>text(id).slice(0,8);
/** Bounded count: exact when the backend has no next page, otherwise "N+". */
const bounded = (data:unknown, pick:(rows:Data[])=>number = rows=>rows.length) => {
  if (data===undefined) return null;
  const value = pick(records(record(data).items));
  return record(data).next_cursor ? `${value}+` : value;
};

function Empty({filtered,onClear,t}:{filtered:boolean;onClear:()=>void;t:Localize}) {
  return <div className="rr-empty"><ShieldCheck size={40} aria-hidden="true"/>
    <strong>{t(filtered ? "noRecordsFiltered" : "noRecordsYet")}</strong>
    {filtered && <Button onClick={onClear}><RotateCw size={14} aria-hidden="true"/> {t("clearFilters")}</Button>}</div>;
}

export function Integrity(props:ManagementProps) {
  const {t,allowed} = props;
  const [tab,setTab] = useState("riskSignals");
  const [days,setDays] = useState("7");
  const [code,setCode] = useState("");
  const [status,setStatus] = useState("");
  const [q,setQ] = useState("");
  const [player,setPlayer] = useState("");
  const [drawer,setDrawer] = useState(false);
  const [refresh,setRefresh] = useState(false);
  const [page,setPage] = useState(0);
  const [size,setSize] = useState(25);
  const [signal,setSignal] = useState<Data>();
  const [run,setRun] = useState("");
  const [history,setHistory] = useState("");
  const readsRuns = canRead(props,runs);
  const list = useResource(signals+"?limit=100&days="+days+(code?"&code="+code:""),canRead(props,signals));
  const review = useResource(runs+"?status=REVIEW_REQUIRED&limit=100",readsRuns);
  const rewards = useResource("/integrity/reward-activity?days="+days,canRead(props,signals));
  const playerRuns = useResource(runs+"?limit=100&player_id="+encodeURIComponent(player),readsRuns && tab==="playerHistory" && /^[a-fA-F0-9-]{36}$/.test(player));
  if (!canRead(props,signals)) return <p>{t("noAccess")}</p>;
  const mayRefresh = allowed(operation("/leaderboards/refresh","POST"));
  const needle = q.trim().toLowerCase();
  const match = (row:Data,...values:unknown[])=>!needle || values.some(value=>text(value).toLowerCase().includes(needle));
  const filtered = !!(code || status || needle || days!=="7");
  const clear = ()=>{setCode("");setStatus("");setQ("");setDays("7");setPage(0);};
  const open = (row:Data)=>{setSignal(row);setRun(text(row.runId));setHistory("");};
  const signalRows = records(record(list.data).items).filter(row=>(!status || row.reviewStatus===status) &&
    match(row,record(row.run).playerId,row.runId,row.code));
  const reviewRows = records(record(review.data).items).filter(row=>match(row,row.playerId,row.id,row.partition));
  const rewardRows = records(record(rewards.data).items).filter(row=>match(row,row.playerId,row.code));
  const tabs:[string,typeof Shield][] = [["riskSignals",Shield],...(readsRuns?[["runReview",PlayCircle],["playerHistory",User]] as [string,typeof Shield][]:[]),["rewardLimits",Gift]];
  const table = (query:ReturnType<typeof useResource>, rows:Data[], columns:string[], map:(row:Data)=>Data, onOpen:(row:Data)=>void, title:string) =>
    query.error ? <LoadError error={query.error} title={title} onRetry={()=>void query.refetch()} t={t}/> : query.isPending ? <Skeleton rows={5}/> :
      <section className="rr-card">{rows.length ? <>
        <DataTable t={t} columns={columns} items={rows.slice(page*size,(page+1)*size).map(map)} onOpen={onOpen}/>
        <Pager page={page} size={size} total={rows.length} more={!!record(query.data).next_cursor} onPage={setPage} onSize={value=>{setSize(value);setPage(0);}} t={t}/>
      </> : <Empty filtered={filtered} onClear={clear} t={t}/>}</section>;
  return <div className="rr-overview">
    <div className="rr-filter-row rr-head-row"><p className="rr-note">{t("advisoryOnly")}</p>
      {mayRefresh && <Button className="primary" onClick={()=>setRefresh(true)}><RefreshCw size={16} aria-hidden="true"/> {t("refreshRankedBoards")}</Button>}</div>
    <KpiRow>
      <Kpi icon={ShieldAlert} label="riskSignalsKpi" value={bounded(list.data)} note={t("lastDays").replace("{n}",days)} t={t}/>
      <Kpi icon={PlayCircle} label="runsAwaitingReview" value={readsRuns ? bounded(review.data) : null} t={t}/>
      <Kpi icon={CheckCircle2} label="reviewedCases" value={bounded(list.data,rows=>rows.filter(row=>row.reviewStatus!=="PENDING").length)} note={t("lastDays").replace("{n}",days)} t={t}/>
      <Kpi icon={Gift} label="rewardLimitSignals" value={rewards.data===undefined ? null : records(record(rewards.data).items).length} note={t("lastDays").replace("{n}",days)} t={t}/>
    </KpiRow>
    <Tabs label="integrity" tabs={tabs} value={tab} onChange={key=>{setTab(key);setPage(0);}} t={t}/>
    <div className="rr-filter-row">
      <label className="rr-search"><Search size={16} aria-hidden="true"/>
        <input type="search" placeholder={t("searchIntegrity")} aria-label={t("searchIntegrity")} value={q} onChange={event=>{setQ(event.target.value);setPage(0);}}/></label>
      <select aria-label={t("range")} value={days} onChange={event=>{setDays(event.target.value);setPage(0);}}>
        {["1","7","30","90"].map(value=><option key={value} value={value}>{t("lastDays").replace("{n}",value)}</option>)}</select>
      {tab==="riskSignals" && <>
        <select aria-label={t("riskCategory")} value={code} onChange={event=>{setCode(event.target.value);setPage(0);}}>
          <option value="">{t("allRiskCategories")}</option>{codes.map(value=><option key={value} value={value}>{t(value)}</option>)}</select>
        <select aria-label={t("status")} value={status} onChange={event=>{setStatus(event.target.value);setPage(0);}}>
          <option value="">{t("allStatuses")}</option>{["PENDING","CLEARED","CONFIRMED"].map(value=><option key={value} value={value}>{t(value)}</option>)}</select>
      </>}
      <Button onClick={()=>setDrawer(true)}><Filter size={16} aria-hidden="true"/> {t("filters")}</Button>
    </div>
    {tab==="riskSignals" && table(list,signalRows,["player","riskType","mode","createdAt","status"],row=>({...row,player:short(record(row.run).playerId),
      riskType:t(text(row.code)),mode:t(mode(record(row.run).partition)),createdAt:when(row.createdAt),status:<Status value={text(row.reviewStatus)} t={t}/>}),open,"integrityUnavailable")}
    {tab==="runReview" && table(review,reviewRows,["player","mode","createdAt","status"],row=>({...row,player:short(row.playerId),mode:t(mode(row.partition)),
      createdAt:when(row.issuedAt),status:<Status value={text(row.status)} t={t}/>}),row=>{setSignal(undefined);setRun(text(row.id));setHistory("");},"integrityUnavailable")}
    {tab==="playerHistory" && <>{!/^[a-fA-F0-9-]{36}$/.test(player) ? <section className="rr-card"><p className="rr-note">{t("playerHistoryHint")}</p></section> :
      table(playerRuns,records(record(playerRuns.data).items),["mode","createdAt","score","status"],row=>({...row,mode:t(mode(row.partition)),createdAt:when(row.issuedAt),
        score:text(record(row.score).score)||"—",status:<Status value={text(row.status)} t={t}/>}),row=>{setSignal(undefined);setRun(text(row.id));},"integrityUnavailable")}</>}
    {tab==="rewardLimits" && table(rewards,rewardRows,["player","day","refused","code"],row=>({...row,player:short(row.playerId),day:text(row.utc_day),code:t(text(row.code))}),
      row=>{setSignal(undefined);setRun("");setHistory(text(row.playerId));},"integrityUnavailable")}
    {drawer && <Drawer title={t("filters")} onClose={()=>setDrawer(false)} t={t}>
      <form className="form-grid" onSubmit={event=>{event.preventDefault();const value=text(new FormData(event.currentTarget).get("player_id")).trim();
        setPlayer(value);if(value){setTab("playerHistory");}setPage(0);setDrawer(false);}}>
        <label>{t("playerId")}<input name="player_id" defaultValue={player} pattern="[0-9a-fA-F-]{36}"/></label>
        <p className="rr-note">{t("playerFilterNote")}</p>
        <div className="toolbar"><Button type="submit" className="primary">{t("apply")}</Button>
          <Button type="button" onClick={()=>{clear();setPlayer("");setDrawer(false);}}>{t("clear")}</Button></div>
      </form></Drawer>}
    {(signal || run || history) && <Drawer title={t(signal ? "signalDetail" : run ? "runDetail" : "playerCompetitionHistory")}
      onClose={()=>{setSignal(undefined);setRun("");setHistory("");}} t={t}>
      <p className="rr-note">{t("advisoryOnly")}</p>
      {signal && <SignalDetail key={text(signal.runId)+text(signal.code)} signal={signal} props={props}/>}
      {run && canRead(props,"/runs/{id}") && <RunDetail key={run} id={run} props={props} onHistory={setHistory}/>}
      {history && readsRuns && <PlayerRuns key={history} id={history} props={props} onOpen={id=>{setSignal(undefined);setRun(id);}}/>}
    </Drawer>}
    {refresh && <Drawer title={t("refreshRankedBoards")} onClose={()=>setRefresh(false)} t={t}>
      <p className="rr-note">{t("refreshBoardsNote")}</p>
      <MutationForm op={operation("/leaderboards/refresh","POST")} title={t("refreshRankedBoards")} t={t} override={{reason}} open
        extraFields={{render:null,parse:()=>({partitions:[]})}} onSuccess={()=>setRefresh(false)}/>
    </Drawer>}
  </div>;
}

function SignalDetail({signal,props}:{signal:Data;props:ManagementProps}) {
  const {t,allowed} = props;
  const id = text(signal.runId);
  const code = text(signal.code);
  const [snapshot,setSnapshot] = useState<unknown>();
  const endpoint = useResource(signals+"?code="+encodeURIComponent(code)+"&limit=100");
  const current = records(record(endpoint.data).items).find(row=>row.runId===id);
  const action = operation("/integrity/signals/{id}/review","POST");
  const status = text(record(snapshot).status || current?.reviewStatus || signal.reviewStatus);
  return <section className="rr-subpanel" key={id+code}><h3>{t(code)}</h3>
    <span className="status">{t(status)}</span>
    <Display value={{createdAt:signal.createdAt,evidence:signal.evidence}} t={t}/>
    {status==="PENDING" && allowed(action) && <MutationForm op={action} params={{id}} t={t} title={t("reviewSignal")}
      override={{reason,decision:{enum:["CLEAR","CONFIRM"],required:true}}}
      extraFields={{render:null,parse:()=>({code})}} onSuccess={setSnapshot}/>}
  </section>;
}

function RunDetail({id,props,onHistory}:{id:string;props:ManagementProps;onHistory:(id:string)=>void}) {
  const {t,allowed} = props;
  const result = useResource("/runs/"+id);
  const data = record(result.data);
  const run = record(data.run);
  const review = operation("/runs/{id}/review","POST");
  const invalidate = operation("/runs/{id}/invalidate","POST");
  const correction = operation("/players/{id}/rp-corrections","POST");
  const refresh = operation("/leaderboards/refresh","POST");
  const playerId = text(run.playerId);
  const partition = text(run.partition);
  return <section className="rr-subpanel"><h3>{t("runDetail")}</h3>
    <QueryState query={result} t={t}/>
    {result.data!==undefined && <>
      <span className="status">{t(text(run.status))}</span>
      <Display value={{id:run.id,playerId,issuedAt:run.issuedAt,partition,score:record(run.score).score,
        ratingEvent:run.ratingEvent,invalidation:data.invalidation}} t={t}/>
      {run.evidence && <details><summary>{t("competitiveEvidence")}</summary><Display value={run.evidence} t={t}/></details>}
      {playerId && <Button onClick={()=>onHistory(playerId)}>{t("playerCompetitionHistory")}</Button>}
      <div className="rr-commands">
        {run.status==="REVIEW_REQUIRED" && allowed(review) && <MutationForm op={review} params={{id}} title={t("reviewRun")}
          extraFields={{render:<p className="rr-note">{t("clearRunScope")}</p>,parse:()=>({})}} t={t}/>}
        {run.status==="ACCEPTED" && allowed(invalidate) && <MutationForm op={invalidate} params={{id}}
          title={t("invalidateScore")} t={t}/>}
        {playerId && allowed(correction) && <MutationForm op={correction} params={{id:playerId}} title={t("correctRp")} t={t}/>}
        {partition && partition.length<=64 && allowed(refresh) && <MutationForm op={refresh}
          title={t("refreshPartition")} t={t} override={{reason}} extraFields={{render:<p>{partition}</p>,parse:()=>({partitions:[partition]})}}/>}
      </div>
    </>}
  </section>;
}

function PlayerRuns({id,props,onOpen}:{id:string;props:ManagementProps;onOpen:(id:string)=>void}) {
  const [cursor,setCursor] = useState("");
  const result = useResource("/runs?player_id="+encodeURIComponent(id)+"&limit=50"+(cursor?"&cursor="+encodeURIComponent(cursor):""));
  const data = record(result.data);
  return <section className="rr-subpanel">
    <h3>{props.t("playerCompetitionHistory")}</h3>
    <QueryState query={result} t={props.t}/>
    {result.data!==undefined && <><DataTable items={records(data.items)} columns={["status","issuedAt","partition","score"]}
      t={props.t} onOpen={row=>onOpen(text(row.id))}/>
      {cursor && <Button onClick={()=>setCursor("")}>{props.t("firstPage")}</Button>}
      {data.next_cursor && <Button onClick={()=>setCursor(text(data.next_cursor))}>{props.t("next")}</Button>}
    </>}
  </section>;
}
