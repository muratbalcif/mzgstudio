import { useState } from "react";
import { Button } from "@mzg/ui";
import { record, records, text, type Data } from "./client";
import { canRead, QueryState, useResource, type ManagementProps } from "./management";
import { DataTable, Display, MutationForm, ReadOperation, operation } from "./operation";

const signals = "/integrity/signals";
const runs = "/runs";
const reason = {required:true,minLength:3,maxLength:500};

export function Integrity(props:ManagementProps) {
  const {t,allowed} = props;
  const [tab,setTab] = useState("riskSignals");
  const [signal,setSignal] = useState<Data>();
  const [run,setRun] = useState("");
  const [history,setHistory] = useState("");
  if (!canRead(props,signals)) return <p>{t("noAccess")}</p>;
  return <>
    <p className="rr-note">{t("advisoryOnly")}</p>
    <div className="toolbar">{["riskSignals","runsInReview","playerCompetitionHistory","rewardActivity"].map(value=><Button key={value}
      aria-pressed={tab===value} onClick={()=>{setTab(value);setSignal(undefined);setRun("");setHistory("");}}>{t(value)}</Button>)}</div>
    {tab==="riskSignals" && <ReadOperation op={operation(signals)} t={t}>{payload=>
      <DataTable items={records(record(payload).items)} columns={["code","reviewStatus","createdAt","runId"]}
        t={t} onOpen={row=>{setSignal(row);setRun(text(row.runId));setHistory("");}}/>}</ReadOperation>}
    {tab==="runsInReview" && canRead(props,runs) && <ReadOperation op={operation(runs)} fixedQuery={{status:"REVIEW_REQUIRED"}} t={t}>
      {payload=><DataTable items={records(record(payload).items)} columns={["id","playerId","status","issuedAt","partition"]}
        t={t} onOpen={row=>{setRun(text(row.id));setHistory("");}}/>}</ReadOperation>}
    {tab==="playerCompetitionHistory" && canRead(props,runs) && <ReadOperation
      op={{...operation(runs),query:{...operation(runs).query,player_id:{...operation(runs).query.player_id,
        required:true,pattern:"^[a-fA-F0-9-]{36}$"}}}} t={t}>
      {payload=><DataTable items={records(record(payload).items)} columns={["id","playerId","status","issuedAt","partition","score"]}
        t={t} onOpen={row=>setRun(text(row.id))}/>}</ReadOperation>}
    {tab==="rewardActivity" && <ReadOperation op={operation("/integrity/reward-activity")} t={t}>{payload=>
      <DataTable items={records(record(payload).items)} columns={["utc_day","playerId","refused","code"]} t={t}
        onOpen={row=>setHistory(text(row.playerId))}/>}</ReadOperation>}
    {signal && <SignalDetail key={text(signal.runId)+text(signal.code)} signal={signal} props={props}/>}
    {run && canRead(props,"/runs/{id}") && <RunDetail key={run} id={run} props={props} onHistory={setHistory}/>}
    {history && canRead(props,runs) && <PlayerRuns key={history} id={history} props={props} onOpen={id=>{setSignal(undefined);setRun(id);}}/>}
    {allowed(operation("/leaderboards/refresh","POST")) && <MutationForm op={operation("/leaderboards/refresh","POST")}
      title={t("refreshRankedBoards")} t={t} override={{reason}} extraFields={{render:null,parse:()=>({partitions:[]})}}/>}
  </>;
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
