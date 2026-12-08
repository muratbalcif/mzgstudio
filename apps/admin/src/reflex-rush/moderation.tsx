import { useState } from "react";
import { Button } from "@mzg/ui";
import { schemas, type Field } from "@mzg/shared/reflex-rush";
import { record, records, resource, text, type Data } from "./client";
import { canRead, QueryState, useResource, type ManagementProps } from "./management";
import { DataTable, Display, Fields, MutationForm, ReadOperation, operation } from "./operation";

const reports = "/moderation/reports";
const report = reports+"/{id}";
const suspensions = "/moderation/suspensions/{id}";
const evidenceRoute = report+"/evidence/{type}/{entityId}";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const reason:Field = {required:true,minLength:3,maxLength:500};
const confirm:Field = {required:true,minLength:36,maxLength:36};
const evidenceTypes = ["RUN","DUEL","NOTE","MESSAGE"];

export function Moderation(props:ManagementProps) {
  const {t} = props;
  const [tab,setTab] = useState("reportQueue");
  const [selected,setSelected] = useState("");
  const [appeal,setAppeal] = useState<Data>();
  if (!canRead(props,reports)) return <p>{t("noAccess")}</p>;
  return <>
    <div className="toolbar">{["reportQueue","appeals"].map(value=><Button key={value} aria-pressed={value===tab}
      onClick={()=>setTab(value)}>{t(value)}</Button>)}</div>
    {tab==="reportQueue" ? <>
      <ReadOperation op={operation(reports)} t={t}>{payload=><DataTable items={records(record(payload).items)}
        columns={["createdAt","priority","reviewStatus","category","assignedTo"]} t={t} onOpen={row=>setSelected(text(row.id))}/>}</ReadOperation>
      {selected && <ReportDetail id={selected} key={selected} props={props}/>}
    </> : <>
      <ReadOperation op={operation("/moderation/appeals")} t={t}>{payload=><DataTable items={records(record(payload).items)}
        columns={["createdAt","playerId","kind","appealStatus","appealReviewedAt"]} t={t} onOpen={setAppeal}/>}</ReadOperation>
      {appeal && <section className="rr-subpanel" key={text(appeal.id)}>
        <h3>{t("appealReview")}</h3>
        <Display value={Object.fromEntries(["id","playerId","kind","appealStatus","appealNote","createdAt","appealReviewedAt","appealReviewedBy"]
          .map(key=>[key,appeal[key]]))} t={t}/>
        {appeal.appealStatus==="PENDING" && props.allowed(operation(suspensions+"/appeal-decision","POST")) &&
          <MutationForm op={operation(suspensions+"/appeal-decision","POST")} params={{id:text(appeal.id)}}
            expected={text(appeal.id)} title={t("appealReview")} t={t} onSuccess={row=>setAppeal(record(row))}/>}
      </section>}
    </>}
  </>;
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
  return <section className="rr-subpanel">
    <h3>{t("reportDetail")}</h3>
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
