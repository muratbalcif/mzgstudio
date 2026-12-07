import { useState, type CSSProperties } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { Field } from "@mzg/shared/reflex-rush";
import { Button } from "@mzg/ui";
import { call, record, records, text, type Data } from "./client";
import { percent } from "./competition-ops";
import { Metrics, QueryState, canRead, useResource, type ManagementProps } from "./management";
import { DataTable, Display, Fields, MutationForm, ReadOperation, errorText, fieldValues, operation, type Localize } from "./operation";

const root = "/challenges/managed";
const route = root + "/{id}";
const kinds = ["DAILY","WEEKLY","SPECIAL_EVENT","SEASON_MISSION"];
const statuses = ["DRAFT","SCHEDULED","ACTIVE","COMPLETED","ARCHIVED","CANCELLED"];
const reason:Field = {required:true,minLength:3,maxLength:500};
const number = (minimum:number,maximum:number,required=false):Field=>({type:"integer",minimum,maximum,required});
const rulesFields:Record<string,Field> = {
  difficulty:{enum:["STANDARD","EXPERT"],required:true}, rounds:number(3,20,true),duration_ms:number(1500,3000,true),
  min_correct:number(1,20,true), attempt_limit:number(1,5),participant_limit:number(1,10000),
  min_ranked_matches:number(0,200), min_client_version:{required:true,pattern:"^\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$"},
  season_id:{pattern:"^[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$"}, sc:number(0,1000),
};
const zone = "Europe/Istanbul";
const localFormatter = new Intl.DateTimeFormat("sv-SE",{timeZone:zone,dateStyle:"short",timeStyle:"medium"});
export function istanbulInput(value:unknown) {
  const date = typeof value === "number" ? new Date(value) : new Date(text(value));
  return Number.isFinite(date.valueOf()) ? localFormatter.format(date).replace(" ","T") : "";
}
export function istanbulUtc(input:string) {
  const local = input.length === 16 ? input+":00" : input;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(local)) throw new Error("invalid");
  const date = new Date(local+"+03:00");
  if (istanbulInput(date.toISOString()) !== local) throw new Error("invalid");
  return date.toISOString();
}
const displayTime = (value:unknown)=>istanbulInput(value).replace("T"," ");

export function Challenges(props:ManagementProps) {
  const {t,allowed} = props;
  const readable = canRead(props,root);
  const templates = useResource("/challenges/templates",readable);
  const pages = useInfiniteQuery({
    queryKey:["rr",root],enabled:readable,initialPageParam:"",
    queryFn:({pageParam})=>call(root+"?limit=100"+(pageParam?"&cursor="+encodeURIComponent(pageParam):"")),
    getNextPageParam:page=>text(record(page).next_cursor)||undefined,
  });
  const [kind,setKind] = useState("DAILY");
  const [status,setStatus] = useState("");
  const [selected,setSelected] = useState("");
  const [wizard,setWizard] = useState(false);
  const [template,setTemplate] = useState("");
  const catalog = record(record(templates.data).items);
  const items = (pages.data?.pages.flatMap(page=>records(record(page).items)) ?? []).filter(row=>row.kind===kind);
  const filtered = items.filter(row=>!status || row.status===status);
  const select = (row:Data)=>setSelected(text(row.id));
  if (!readable) return <p>{t("noAccess")}</p>;
  return <>
    <p className="rr-note">{t("managedCompatibility")} · {zone}</p>
    <div className="toolbar" aria-label={t("kind")}>{kinds.map(value=>
      <Button key={value} aria-pressed={kind===value} onClick={()=>{setKind(value);setSelected("");}}>{t(value)}</Button>)}</div>
    {pages.isPending && <p role="status">{t("loading")}</p>}
    {pages.error && <p role="alert">{errorText(pages.error,t)} <Button onClick={()=>void pages.refetch()}>{t("retry")}</Button></p>}
    {pages.data && <>
      <h3>{t(kind)}</h3>
      <label>{t("status")}<select value={status} onChange={event=>setStatus(event.target.value)}>
        <option value="">{t("allStatuses")}</option>{statuses.map(value=><option key={value} value={value}>{t(value)}</option>)}
      </select></label>
      <DataTable items={filtered.map(row=>({...row,startsAt:displayTime(row.startsAt),endsAt:displayTime(row.endsAt)}))}
        columns={["title","status","startsAt","endsAt","version"]} onOpen={select} t={t}/>
      <ChallengeCalendar rows={filtered} t={t} onOpen={select}/>
      {pages.hasNextPage && <Button disabled={pages.isFetchingNextPage} onClick={()=>void pages.fetchNextPage()}>{t("loadMoreChallenges")}</Button>}
    </>}
    {kind==="DAILY" && canRead(props,"/challenges/daily") && <details><summary>{t("legacyDaily")}</summary>
      <ReadOperation op={operation("/challenges/daily")} t={t}>{payload=><DataTable items={records(record(payload).items)}
        columns={["utcDate","completions","attempts"]} t={t}/>}</ReadOperation>
    </details>}
    <section className="rr-subpanel"><h3>{t("challengeTemplates")}</h3>
      <QueryState query={templates} t={t}/>
      {templates.data!==undefined && <DataTable t={t} columns={["template","rounds","duration_ms","min_correct","games"]}
        items={Object.entries(catalog).map(([name,value])=>({template:name,...record(value)}))}/>}
      {allowed(operation(root,"POST")) && Object.keys(catalog).length>0 && <>
        <Button onClick={()=>{setWizard(!wizard);setTemplate("");}}>{t(wizard?"cancel":"newChallenge")}</Button>
        {wizard && <section>
          <label>{t("chooseTemplate")}<select value={template} onChange={event=>setTemplate(event.target.value)}>
            <option value="">—</option>{Object.keys(catalog).map(value=><option key={value} value={value}>{t(value)}</option>)}
          </select></label>
          {template && <ChallengeForm key={kind+template} catalog={catalog} initial={{kind,rules:{template}}}
            t={t} onSaved={row=>{setWizard(false);setStatus("");setKind(text(row.kind));select(row);}}/>}
        </section>}
      </>}
    </section>
    {selected && <ChallengeDetail key={selected} id={selected} catalog={catalog} props={props}
      onOpen={row=>{setStatus("");setKind(text(row.kind));select(row);}}/>}
  </>;
}

function ChallengeCalendar({rows,t,onOpen}:{rows:Data[];t:Localize;onOpen:(row:Data)=>void}) {
  const [month,setMonth] = useState(()=>istanbulInput(new Date().toISOString()).slice(0,7));
  const [year,m] = month.split("-").map(Number);
  const count = new Date(Date.UTC(year,m,0)).getUTCDate();
  const start = (new Date(Date.UTC(year,m-1,1)).getUTCDay()+6)%7;
  return <section className="rr-subpanel">
    <h4>{t("challengeCalendar")}</h4>
    <label>{t("calendarMonth")}<input type="month" value={month} onChange={event=>{if (event.target.value) setMonth(event.target.value);}}/></label>
    <ol className="rr-calendar" aria-label={t("challengeCalendar")} style={{"--calendar-start":start+1} as CSSProperties}>
      {Array.from({length:count},(_,index)=>{
        const day = month+"-"+String(index+1).padStart(2,"0");
        const entries = rows.filter(row=>row.status!=="CANCELLED" && istanbulInput(row.startsAt).slice(0,10)<=day &&
          istanbulInput(Date.parse(text(row.endsAt))-1).slice(0,10)>=day);
        return <li key={day}><time dateTime={day}>{index+1}</time>{entries.map(row=>
          <button key={text(row.id)} type="button" onClick={()=>onOpen(row)}>{text(row.title)}</button>)}</li>;
      })}
    </ol>
  </section>;
}

function ChallengeForm({initial,catalog,id,duplicate=false,t,onSaved}:{
  initial:Data;catalog:Data;id?:string;duplicate?:boolean;t:Localize;onSaved:(row:Data)=>void;
}) {
  const rules = record(initial.rules);
  const [template,setTemplate] = useState(text(rules.template));
  const preset = record(catalog[template]);
  const defaults = template===rules.template ? {...preset,...rules} : preset;
  const games = [...new Set(Object.values(catalog).flatMap(value=>{
    const list = record(value).games;
    return Array.isArray(list) ? list.map(text) : [];
  }))];
  const chosen = Array.isArray(defaults.games)?defaults.games:[];
  const path = duplicate ? route+"/duplicate" : id ? route : root;
  return <MutationForm op={operation(path,id && !duplicate?"PATCH":"POST")} title={t(duplicate?"duplicateChallenge":id?"editChallenge":"defineChallenge")}
    params={id?{id}:{}} t={t} override={{reason}} onSuccess={row=>onSaved(record(row))} extraFields={{
      render:<>
        <p className="rr-note">{t("challengeLanguage")}</p>
        <div className="form-grid">
          <label>{t("title")}<input name="title" required maxLength={100} defaultValue={duplicate?"":text(initial.title)}/></label>
          {!duplicate && <Fields fields={{kind:{enum:kinds,required:true}}} defaults={initial} t={t}/>}
          <label>{t("startsAt")} ({zone})<input type="datetime-local" name="start" step="1" required defaultValue={duplicate?"":istanbulInput(initial.startsAt)}/></label>
          <label>{t("endsAt")} ({zone})<input type="datetime-local" name="end" step="1" required defaultValue={duplicate?"":istanbulInput(initial.endsAt)}/></label>
          {!duplicate && <label>{t("template")}<select value={template} onChange={event=>setTemplate(event.target.value)}>
            {Object.keys(catalog).map(value=><option key={value} value={value}>{t(value)}</option>)}
          </select></label>}
        </div>
        {!duplicate && <div key={template}>
          <div className="form-grid"><Fields fields={rulesFields} defaults={{difficulty:"STANDARD",...defaults}} t={t}/></div>
          <fieldset><legend>{t("games")}</legend><div className="rr-choice-grid">{games.map(game=>
            <label className="check" key={game}><input type="checkbox" name="game" value={game} defaultChecked={chosen.includes(game)}/>{t(game)}</label>)}</div></fieldset>
          <label>{t("cosmeticIds")}<input name="cosmetics" defaultValue={Array.isArray(rules.cosmetics)?rules.cosmetics.join(", "):""}/></label>
        </div>}
      </>,
      parse:form=>{
        const starts_at = istanbulUtc(text(form.get("start")));
        const ends_at = istanbulUtc(text(form.get("end")));
        const duration = Date.parse(ends_at)-Date.parse(starts_at);
        const title = text(form.get("title")).trim();
        if (!title || duration<=0 || duration>92*86400000) throw new Error("invalid");
        const definition = {title,starts_at,ends_at};
        if (duplicate) return {definition};
        const values = fieldValues(form,rulesFields);
        const kind = text(form.get("kind"));
        const cosmetics = text(form.get("cosmetics")).split(",").map(value=>value.trim()).filter(Boolean);
        const selectedGames = form.getAll("game").map(text);
        if (!selectedGames.length || cosmetics.length>5 || new Set(cosmetics).size!==cosmetics.length ||
            cosmetics.some(value=>!(/^[a-z0-9_.-]{1,64}$/).test(value)) || Number(values.min_correct)>Number(values.rounds) ||
            (values.difficulty==="EXPERT" && Number(values.duration_ms)>2000) || (kind==="SEASON_MISSION" && !values.season_id)) throw new Error("invalid");
        return {definition:{...definition,kind,rules:{...values,template,games:selectedGames,cosmetics}}};
      },
    }}/>
}

function ChallengeDetail({id,props,catalog,onOpen}:{id:string;props:ManagementProps;catalog:Data;onOpen:(row:Data)=>void}) {
  const {t,allowed} = props;
  const target = root+"/"+id;
  const detail = useResource(target);
  const preview = useResource(target+"/reward-preview");
  const [failed,setFailed] = useState<Data>();
  const output = record(detail.data);
  const challenge = record(output.challenge);
  const metrics = record(output.metrics);
  const rewards = records(metrics.rewards);
  const group = (status:string)=>rewards.find(row=>row.status===status);
  const count = (status:string)=>Number(record(group(status)?._count)._all ?? 0);
  const change = operation(route+"/status","POST");
  const retry = operation(route+"/retry-reward","POST");
  const start = Date.parse(text(challenge.startsAt));
  const future = start>Date.now();
  const commands = [
    ...(challenge.status==="DRAFT" && future ? ["SCHEDULED"] : []),
    ...(challenge.status==="DRAFT" || challenge.status==="SCHEDULED" && future ? ["CANCELLED"] : []),
    ...(challenge.status==="COMPLETED" ? ["ARCHIVED"] : []),
  ];
  return <section className="rr-subpanel">
    <QueryState query={detail} t={t}/>
    {detail.data!==undefined && <>
      <h3>{text(challenge.title)} · <span className="status">{t(text(challenge.status))}</span></h3>
      <p>{displayTime(challenge.startsAt)} – {displayTime(challenge.endsAt)} · {zone}</p>
      {challenge.status!=="DRAFT" && <p className="rr-note">{t("rulesLocked")}</p>}
      <Display value={challenge.rules} t={t}/>
      <Metrics t={t} rows={[
        {label:"participants",value:metrics.participants},{label:"completionRate",value:percent(metrics.completion_rate)},
        {label:"averageCompletion",value:null},{label:"abandonmentRate",value:percent(metrics.abandonment_rate)},
        {label:"rewardsGranted",value:count("GRANTED")},{label:"failedGrants",value:count("FAILED")},
        {label:"eligiblePlayers",value:null},{label:"scDistributed",value:record(group("GRANTED")?._sum).sc??0},
      ]}/>
      <h4>{t("rewardPreview")}</h4>
      <QueryState query={preview} t={t}/>
      {preview.data!==undefined && <Display value={preview.data} t={t}/>}
      <div className="rr-commands">
        {allowed(operation(route,"PATCH")) && challenge.status==="DRAFT" && Object.keys(catalog).length>0 &&
          <ChallengeForm key={text(challenge.version)} initial={challenge} catalog={catalog} id={id} t={t} onSaved={onOpen}/>}
        {allowed(operation(route+"/duplicate","POST")) &&
          <ChallengeForm initial={challenge} catalog={catalog} id={id} duplicate t={t} onSaved={onOpen}/>}
        {allowed(change) && commands.filter(value=>value!=="SCHEDULED" || preview.data!==undefined && !preview.error && !preview.isFetching)
          .map(value=><MutationForm key={value+text(challenge.version)} op={change} params={{id}} title={t("command_"+value)} t={t}
            override={{reason}} extraFields={{render:null,parse:()=>({status:value})}}
            beforeConfirm={value==="SCHEDULED"?()=>!!preview.data&&!preview.isFetching&&!preview.error&&start>Date.now():undefined}/>)}
      </div>
      <h4>{t("versionHistory")}</h4>
      <DataTable items={records(output.revisions).map(row=>({...row,createdAt:displayTime(row.createdAt)}))}
        columns={["version","createdAt","definition"]} t={t}/>
      {canRead(props,route+"/reward-failures") && <section>
        <h4>{t("failedGrants")}</h4>
        <ReadOperation op={operation(route+"/reward-failures")} params={{id}} t={t}>{payload=>
          <DataTable items={records(record(payload).items)} columns={["playerId","failureCode","sc","cosmetics"]} t={t} onOpen={setFailed}/>}</ReadOperation>
        {failed && allowed(retry) && <MutationForm key={text(failed.playerId)} op={retry} params={{id}} title={t("retryGrant")} t={t}
          override={{reason}} extraFields={{render:<p>{text(failed.playerId)}</p>,parse:()=>({player_id:failed.playerId})}}
          onSuccess={()=>setFailed(undefined)}/>}
      </section>}
    </>}
  </section>;
}
