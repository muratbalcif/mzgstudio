import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, Filter, Flag, RotateCw, Scale, Search, ShieldCheck } from "lucide-react";
import { Button } from "@mzg/ui";
import { Drawer, Kpi, KpiRow, LoadError, Pager, Skeleton, Status, Tabs } from "./kit";
import { schemas, type Field } from "@mzg/shared/reflex-rush";
import { call, record, records, resource, text, type Data } from "./client";
import { canRead, QueryState, useResource, type ManagementProps } from "./management";
import { DataTable, Display, Fields, MutationForm, ReadOperation, istanbulInput, operation, type Localize } from "./operation";

const reports = "/moderation/reports";
const report = reports+"/{id}";
const suspensions = "/moderation/suspensions/{id}";
const evidenceRoute = report+"/evidence/{type}/{entityId}";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const reason:Field = {required:true,minLength:3,maxLength:500};
const confirm:Field = {required:true,minLength:36,maxLength:36};
const evidenceTypes = ["RUN","DUEL","NOTE","MESSAGE"];

type Filters = {status:string;category:string;priority:string;assigned_to:string;target_id:string};
const noFilters:Filters = {status:"",category:"",priority:"",assigned_to:"",target_id:""};
const open = ["PENDING","IN_REVIEW"], done = ["ACTIONED","DISMISSED"];
const when = (value:unknown)=>value ? istanbulInput(value).replace("T"," ") : "—";
const player = (row:Data)=>{ const target = record(row.target); return text(record(target.profile).displayName) || text(target.publicCode) || text(row.targetId).slice(0,8); };

/** Count from one bounded page: exact when the backend says there is no next page, otherwise "100+". */
function useCount(path:string, enabled:boolean, pick:(rows:Data[])=>number = rows=>rows.length) {
  const query = useResource(path, enabled);
  if (query.data===undefined) return null;
  const data = record(query.data);
  const value = pick(records(data.items));
  return data.next_cursor ? `${value}+` : value;
}

function Empty({filtered,onClear,t}:{filtered:boolean;onClear:()=>void;t:Localize}) {
  return <div className="rr-empty"><ShieldCheck size={40} aria-hidden="true"/>
    <strong>{t(filtered ? "noReportsFiltered" : "noReportsYet")}</strong>
    <p>{t(filtered ? "noReportsFilteredNote" : "noReportsNote")}</p>
    {filtered && <Button onClick={onClear}><RotateCw size={14} aria-hidden="true"/> {t("clearFilters")}</Button>}</div>;
}

function Reports({props,statuses}:{props:ManagementProps;statuses:string[]}) {
  const {t} = props;
  const [filters,setFilters] = useState<Filters>(noFilters);
  const [q,setQ] = useState("");
  const [drawer,setDrawer] = useState(false);
  const [page,setPage] = useState(0);
  const [size,setSize] = useState(25);
  const [selected,setSelected] = useState("");
  const search = new URLSearchParams(Object.entries(filters).filter(([,value])=>value));
  const pages = useInfiniteQuery({
    queryKey:["rr",reports,search.toString()], initialPageParam:"",
    queryFn:({pageParam})=>call(reports+"?limit=100"+(search.size?"&"+search:"")+(pageParam?"&cursor="+encodeURIComponent(pageParam):"")),
    getNextPageParam:last=>text(record(last).next_cursor)||undefined,
  });
  const needle = q.trim().toLowerCase();
  const rows = (pages.data?.pages.flatMap(item=>records(record(item).items)) ?? []).filter(row=>statuses.includes(text(row.reviewStatus)) &&
    (!needle || [player(row),text(record(row.target).publicCode),row.targetId,row.id,row.category].some(value=>text(value).toLowerCase().includes(needle))));
  const count = Object.values(filters).filter(Boolean).length;
  const clear = ()=>{setFilters(noFilters);setQ("");setPage(0);};
  const goTo = (next:number)=>{ if((next+1)*size>rows.length && pages.hasNextPage) void pages.fetchNextPage(); setPage(next); };
  return <>
    <div className="rr-filter-row">
      <label className="rr-search"><Search size={16} aria-hidden="true"/>
        <input type="search" placeholder={t("searchReports")} aria-label={t("searchReports")} value={q} onChange={event=>{setQ(event.target.value);setPage(0);}}/></label>
      <select aria-label={t("status")} value={filters.status} onChange={event=>{setFilters({...filters,status:event.target.value});setPage(0);}}>
        <option value="">{t("allStatuses")}</option>{statuses.map(key=><option key={key} value={key}>{t(key)}</option>)}</select>
      <select aria-label={t("priority")} value={filters.priority} onChange={event=>{setFilters({...filters,priority:event.target.value});setPage(0);}}>
        <option value="">{t("allPriorities")}</option>{["URGENT","HIGH","NORMAL","LOW"].map(key=><option key={key} value={key}>{t(key)}</option>)}</select>
      <Button onClick={()=>setDrawer(true)}><Filter size={16} aria-hidden="true"/> {t("filters")}{count ? ` (${count})` : ""}</Button>
    </div>
    {pages.error ? <LoadError error={pages.error} title="reportsUnavailable" onRetry={()=>void pages.refetch()} t={t}/> :
      pages.isPending ? <Skeleton rows={5}/> : <section className="rr-card">
        {rows.length ? <DataTable t={t} columns={["player","category","priority","status","assignedTo","createdAt"]} onOpen={row=>setSelected(text(row.id))}
          items={rows.slice(page*size,(page+1)*size).map(row=>({id:row.id,player:player(row),category:t(text(row.category)),
            priority:<Status value={text(row.priority)} t={t}/>,status:<Status value={text(row.reviewStatus)} t={t}/>,
            assignedTo:text(row.assignedTo)||t("unassigned"),createdAt:when(row.createdAt)}))}/> :
          <Empty filtered={!!count || !!needle} onClear={clear} t={t}/>}
        {rows.length>0 && <Pager page={page} size={size} total={rows.length} more={pages.hasNextPage} onPage={goTo} onSize={value=>{setSize(value);setPage(0);}} t={t}/>}
      </section>}
    {drawer && <Drawer title={t("filters")} onClose={()=>setDrawer(false)} t={t}>
      <form className="form-grid" onSubmit={event=>{
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setFilters({...filters,category:text(form.get("category")).trim(),assigned_to:text(form.get("assigned_to")).trim(),target_id:text(form.get("target_id")).trim()});
        setPage(0);setDrawer(false);
      }}>
        <label>{t("category")}<input name="category" defaultValue={filters.category} maxLength={32}/></label>
        <label>{t("assignedTo")}<input name="assigned_to" defaultValue={filters.assigned_to} maxLength={64}/></label>
        <label>{t("reportedPlayerId")}<input name="target_id" defaultValue={filters.target_id} pattern="[0-9a-fA-F-]{36}"/></label>
        <div className="toolbar"><Button type="submit" className="primary">{t("apply")}</Button>
          <Button type="button" onClick={()=>{clear();setDrawer(false);}}>{t("clear")}</Button></div>
      </form>
    </Drawer>}
    {selected && <Drawer title={t("reportDetail")} onClose={()=>setSelected("")} t={t}><ReportDetail id={selected} key={selected} props={props}/></Drawer>}
  </>;
}

export function Moderation(props:ManagementProps) {
  const {t} = props;
  const [tab,setTab] = useState("reportQueue");
  const [appeal,setAppeal] = useState<Data>();
  const readable = canRead(props,reports);
  const appealsReadable = canRead(props,"/moderation/appeals");
  const pending = useCount(reports+"?status=PENDING&limit=100",readable);
  const reviewing = useCount(reports+"?status=IN_REVIEW&limit=100",readable);
  const high = (rows:Data[])=>rows.filter(row=>["HIGH","URGENT"].includes(text(row.priority)) && open.includes(text(row.reviewStatus))).length;
  const urgent = useCount(reports+"?priority=URGENT&limit=100",readable,high);
  const highOnly = useCount(reports+"?priority=HIGH&limit=100",readable,high);
  const appeals = useCount("/moderation/appeals?status=PENDING",appealsReadable);
  if (!readable) return <p>{t("noAccess")}</p>;
  const sum = urgent===null || highOnly===null ? null : typeof urgent==="number" && typeof highOnly==="number" ? urgent+highOnly : `${parseInt(String(urgent))+parseInt(String(highOnly))}+`;
  return <div className="rr-overview">
    <KpiRow>
      <Kpi icon={Flag} label="pendingReports" value={pending} t={t}/>
      <Kpi icon={Clock} label="inReviewReports" value={reviewing} t={t}/>
      <Kpi icon={AlertTriangle} label="highPriorityCases" value={sum} note="openOnly" t={t}/>
      <Kpi icon={Scale} label="pendingAppeals" value={appealsReadable ? appeals : null} t={t}/>
    </KpiRow>
    <Tabs label="moderation" tabs={[["reportQueue",Flag],...(appealsReadable?[["appeals",Scale] as [string,typeof Flag]]:[]),["resolved",CheckCircle2]]} value={tab} onChange={setTab} t={t}/>
    {tab==="reportQueue" && <Reports key="queue" props={props} statuses={open}/>}
    {tab==="resolved" && <Reports key="resolved" props={props} statuses={done}/>}
    {tab==="appeals" && <>
      <ReadOperation op={operation("/moderation/appeals")} t={t}>{payload=>records(record(payload).items).length ?
        <DataTable items={records(record(payload).items).map(row=>({...row,appealStatus:<Status value={text(row.appealStatus)} t={t}/>,createdAt:when(row.createdAt)}))}
          columns={["createdAt","playerId","kind","appealStatus","appealReviewedAt"]} t={t} onOpen={row=>setAppeal(records(record(payload).items).find(item=>item.id===row.id))}/> :
        <div className="rr-empty"><Scale size={40} aria-hidden="true"/><strong>{t("noAppeals")}</strong></div>}</ReadOperation>
      {appeal && <Drawer title={t("appealReview")} onClose={()=>setAppeal(undefined)} t={t}><section key={text(appeal.id)}>
        <Display value={Object.fromEntries(["playerId","kind","appealStatus","appealNote","createdAt","appealReviewedAt","appealReviewedBy"]
          .map(key=>[key,appeal[key]]))} t={t}/>
        {appeal.appealStatus==="PENDING" && props.allowed(operation(suspensions+"/appeal-decision","POST")) &&
          <MutationForm op={operation(suspensions+"/appeal-decision","POST")} params={{id:text(appeal.id)}}
            expected={text(appeal.id)} title={t("appealReview")} t={t} onSuccess={row=>setAppeal(record(row))}/>}
      </section></Drawer>}
    </>}
  </div>;
}

function ReportDetail({id,props}:{id:string;props:ManagementProps}) {
  const {t,allowed} = props;
  const detail = useResource(resource(report,{id}));
  const payload = record(detail.data);
  const info = record(payload.report);
  const [reference,setReference] = useState<Data>();
  const update = operation(report,"PATCH");
  const roleCanWrite = allowed(update);
  const closed = ["ACTIONED","DISMISSED"].includes(text(info.reviewStatus));
  const playerId = text(info.targetId);
  const hasRef = reference!==undefined && evidenceTypes.includes(text(reference.type)) && uuid.test(text(reference.id));
  const attachment = useResource(hasRef?resource(evidenceRoute,{id,type:text(reference?.type),entityId:text(reference?.id)}):"",hasRef);
  const note = operation(report+"/notes","POST");
  const warning = operation(report+"/warnings","POST");
  const notes = records(payload.notes);
  const history = records(payload.history);
  const evidence = records(info.evidence);
  return <section>
    <QueryState query={detail} t={t}/>
    {detail.data!==undefined && <>
      <div className="toolbar"><span className="status">{t(text(info.reviewStatus))}</span>
        <span className="status">{t(text(info.priority))}</span></div>
      <Display value={{id:info.id,category:info.category,detail:info.detail,
        assignedTo:info.assignedTo,createdAt:info.createdAt,resolution:info.resolution,resolvedAt:info.resolvedAt,target_report_count:payload.target_report_count}} t={t}/>
      <h4>{t("linkedEvidence")}</h4>
      <DataTable items={evidence} columns={["type","id"]} t={t}
        onOpen={row=>{if(evidenceTypes.includes(text(row.type)) && uuid.test(text(row.id))) setReference(row);}}/>
      {hasRef && <><QueryState query={attachment} t={t}/>{attachment.data!==undefined && <Display value={attachment.data} t={t}/>}</>}
      <h4>{t("internalNotes")}</h4>
      <DataTable items={notes} columns={["createdAt","actorId","body"]} t={t}/>
      <div className="rr-commands">
        {roleCanWrite && <>
          <MutationForm op={update} params={{id}} title={t("moderatorAssignment")} t={t}
            override={{reason,assigned_to:{...schemas.ReportUpdateDto.assigned_to,required:true},
              priority:schemas.ReportUpdateDto.priority}} defaults={{assigned_to:info.assignedTo,priority:info.priority}}/>
          <MutationForm op={update} params={{id}} title={t("clearAssignment")} t={t} override={{reason}}
            extraFields={{render:null,parse:()=>({assigned_to:null})}}/>
          <MutationForm op={update} params={{id}} title={t("setReportPriority")} t={t}
            override={{reason,priority:{...schemas.ReportUpdateDto.priority,required:true}}} defaults={{priority:info.priority}}/>
          <MutationForm op={update} params={{id}} title={t("attachEvidence")} t={t} override={{reason}} extraFields={{
            render:<div className="form-grid"><Fields fields={{type:{enum:evidenceTypes,required:true},entityId:{required:true,minLength:36,maxLength:36}}} t={t}/></div>,
            parse:form=>{
              const ref = text(form.get("entityId")).trim();
              if (!uuid.test(ref)) throw new Error("invalid");
              return {evidence:[{type:text(form.get("type")),id:ref}]};
            },
          }}/>
          {closed ? <MutationForm op={update} params={{id}} title={t("reopenReport")} t={t} expected={id}
            override={{reason,confirm}} extraFields={{render:null,parse:()=>({status:"IN_REVIEW"})}}/> :
            <>
              {info.reviewStatus==="PENDING" && <MutationForm op={update} params={{id}} title={t("startReview")} t={t}
                override={{reason}} extraFields={{render:null,parse:()=>({status:"IN_REVIEW"})}}/>}
              <MutationForm op={update} params={{id}} title={t("resolveReport")} t={t} expected={id}
                override={{reason,confirm,status:{enum:["ACTIONED","DISMISSED"],required:true},
                  resolution:{...schemas.ReportUpdateDto.resolution,required:true}}}/>
            </>}
        </>}
        {allowed(note) && <MutationForm op={note} params={{id}} title={t("addInternalNote")} t={t}/>}
        {allowed(warning) && <MutationForm op={warning} params={{id}} title={t("issueWarning")} t={t} expected={id}/>}
      </div>
      <h4>{t("moderationTimeline")}</h4>
      <DataTable items={history} columns={["createdAt","action","actorId","actorRole","reason"]} t={t}/>
      {uuid.test(playerId) && <SuspensionTools playerId={playerId} items={records(payload.target_suspensions)} props={props}/>}
      {canRead(props,"/audit") && <details><summary>{t("audit")}</summary>
        <ReadOperation op={{...operation("/audit"),query:{cursor:{type:"string"}}}} fixedQuery={{target_type:"REPORT",target_id:id}} t={t}>
          {data=><DataTable items={records(record(data).items)} columns={["createdAt","action","actorId","reason","outcome"]} t={t}/>}
        </ReadOperation></details>}
    </>}
  </section>;
}

function SuspensionTools({playerId,items,props}:{playerId:string;items:Data[];props:ManagementProps}) {
  const {t,allowed,permissions} = props;
  const [selected,setSelected] = useState("");
  const row = items.find(item=>item.id===selected);
  const active = items.find(item=>!item.liftedAt && (!item.endsAt || Date.parse(text(item.endsAt))>Date.now()));
  const suspend = operation("/players/{id}/suspend","POST");
  const lift = operation("/players/{id}/unsuspend","POST");
  const intake = operation(suspensions+"/appeal","POST");
  const decision = operation(suspensions+"/appeal-decision","POST");
  const permanent = permissions.includes("players.suspend.permanent");
  return <section className="rr-subpanel">
    <h4>{t("suspensionManagement")}</h4>
    <DataTable items={items} columns={["kind","createdAt","endsAt","liftedAt","appealStatus"]} t={t} onOpen={item=>setSelected(text(item.id))}/>
    {!active && allowed(suspend) && <div className="rr-commands">
      <MutationForm op={suspend} params={{id:playerId}} title={t("temporarySuspension")} t={t}
        override={{reason,ends_at:{...schemas.SuspendDto.ends_at,required:true}}}
        extraFields={{render:null,parse:()=>({kind:"TEMPORARY"})}}/>
      {permanent && <MutationForm op={suspend} params={{id:playerId}} title={t("permanentSuspension")} t={t}
        override={{reason,confirm}} expected={playerId} extraFields={{render:null,parse:()=>({kind:"PERMANENT"})}}/>}
    </div>}
    {active && allowed(lift) && (active.kind!=="PERMANENT"||permanent) &&
      <MutationForm op={lift} params={{id:playerId}} title={t("liftSuspension")} t={t}/>}
    {row && allowed(intake) && row.appealStatus!=="PENDING" &&
      <MutationForm op={intake} params={{id:selected}} title={t("recordAppeal")} t={t}/>}
    {row?.appealStatus==="PENDING" && allowed(decision) &&
      <MutationForm op={decision} params={{id:selected}} title={t("appealReview")} t={t} expected={selected}/>}
  </section>;
}
