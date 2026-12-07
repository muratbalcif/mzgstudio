import { useState } from "react";
import type { Field } from "@mzg/shared/reflex-rush";
import { record, records, text, type Data } from "./client";
import { Metrics, QueryState, canRead, useResource, type ManagementProps } from "./management";
import { DataTable, Fields, MutationForm, fieldValues, operation, type Localize } from "./operation";

const reason: Field = {required:true, minLength:3, maxLength:500};
const integer = (minimum:number, maximum:number): Field => ({type:"integer",minimum,maximum});
const difficulties = ["easy","normal","hard","expert","legendary"];
const skills = ["BEGINNER","AMATEUR","INTERMEDIATE","PROFESSIONAL","ELITE"];
const categories = ["reaction","color","shape","logic","direction"];
const botFields = {target:integer(0,500),leaderboard_target:integer(0,500),score_interval_minutes:integer(1,1440)};
const aiFields = {
  timeout_seconds:integer(5,120),fallback_seconds:integer(5,120),rounds:integer(3,10),
  default_difficulty:{enum:difficulties},
};
const presetFields = {reaction_min:integer(130,2500),reaction_max:integer(130,2500),
  accuracy_min:{type:"number",minimum:0.1,maximum:0.99}, accuracy_max:{type:"number",minimum:0.1,maximum:0.99}};
type Domain = "bots" | "ai";

export function CompetitionPolicy(props: ManagementProps & {domain:Domain}) {
  const {domain,t,permissions,allowed} = props;
  const readable = canRead(props,"/config/{domain}");
  const writable = permissions.includes(`liveconfig.${domain}.write`) && allowed(operation("/config/{domain}/drafts","POST"));
  const history = useResource("/config/" + domain,readable);
  const [selected,setSelected] = useState("");
  const data = record(history.data);
  const items = records(data.items);
  const published = items.find(row=>row.status === "PUBLISHED");
  const version = items.find(row=>text(row.version) === selected);
  if (!readable) return <p>{t("noAccess")}</p>;
  return <section className="rr-subpanel">
    <h3>{t("runtimePolicy")}</h3>
    <QueryState query={history} t={t}/>
    {history.data !== undefined && <>
      <Metrics t={t} rows={[
        {label:"publishedVersion",value:published?.version ?? data.current_version},
        {label:"backendVersion",value:data.current_version},
        ...(domain === "ai" ? [{label:"deviceVersion",value:null}] : []),
      ]}/>
      <p>{t("min_client_version")} · {text(published?.minClientVersion) || "—"}</p>
      <p className="rr-note">{t(domain === "ai" ? "aiCompatibility" : "policyEnvironment")}</p>
      {writable && <PolicyDraft key={text(published?.version)} domain={domain} policy={record(published?.payload)}
        minimum={text(published?.minClientVersion)} t={t} onSaved={row=>setSelected(text(record(row).version))}/>}
      <h4>{t("versionHistory")}</h4>
      <DataTable items={items} columns={["version","status","minClientVersion","publishedAt","note"]} t={t}
        onOpen={row=>setSelected(text(row.version))}/>
      {version && <PolicyVersion key={selected} domain={domain} row={version} current={data.current_version} t={t} writable={writable}/>}
    </>}
  </section>;
}

function PolicyDraft({domain,policy,minimum,t,onSaved}: {
  domain:Domain; policy:Data; minimum:string; t:Localize; onSaved:(row:unknown)=>void;
}) {
  const bot = domain === "bots";
  const switches = Object.fromEntries((bot ? ["enabled","leaderboards","dynamic_scores","auto_reduction"] :
    ["quick_match","ai_battle","adaptive_difficulty","fallback"]).map(key=>[key,{type:"boolean"}]));
  const fields = {...switches,...(bot ? botFields : aiFields)};
  const distribution = Object.fromEntries(skills.map(skill=>[skill,integer(0,100)]));
  const presetInputs = (difficulty:string) => Object.fromEntries(Object.entries(presetFields).map(([key,value])=>[difficulty+"_"+key,value]));
  return <MutationForm op={operation("/config/{domain}/drafts","POST")} params={{domain}} t={t} title={t("newPolicyDraft")}
    override={{reason,note:{maxLength:500},min_client_version:{pattern:"^\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$"}}}
    defaults={{min_client_version:minimum}} onSuccess={onSaved} extraFields={{
      render:<>
        <p className="rr-note">{t("policyBlank")}</p>
        <div className="form-grid"><Fields fields={fields} defaults={policy} t={t}/></div>
        {bot ? <fieldset><legend>{t("difficultyDistribution")}</legend>
          <div className="form-grid"><Fields fields={distribution} defaults={record(policy.distribution)} t={t}/></div>
        </fieldset> : <>
          <fieldset><legend>{t("gameCategories")}</legend><div className="rr-choice-grid">{categories.map(category=>
            <label className="check" key={category}><input type="checkbox" name={category}
              defaultChecked={Array.isArray(policy.categories) && policy.categories.includes(category)}/>{t(category)}</label>)}</div></fieldset>
          {difficulties.map(difficulty=>{
            const preset = record(record(policy.presets)[difficulty]);
            const reaction = Array.isArray(preset.reaction_ms) ? preset.reaction_ms : [];
            const accuracy = Array.isArray(preset.accuracy) ? preset.accuracy : [];
            const defaults = Object.fromEntries(Object.keys(presetInputs(difficulty)).map((key,index)=>[key,[...reaction,...accuracy][index]]));
            return <fieldset key={difficulty}><legend>{t(difficulty)}</legend><div className="form-grid">
              <Fields fields={presetInputs(difficulty)} defaults={defaults} t={key=>t(key.slice(difficulty.length+1))}/>
            </div></fieldset>;
          })}
        </> }
      </>,
      parse:form=>{
        const payload = fieldValues(form,fields);
        if (bot) {
          const values = fieldValues(form,distribution);
          if (Object.keys(values).length) {
            if (Object.keys(values).length !== skills.length || Object.values(values).reduce<number>((n,v)=>n+Number(v),0) !== 100) throw new Error("invalid");
            payload.distribution = values;
          }
        } else {
          if (payload.timeout_seconds !== undefined || payload.fallback_seconds !== undefined) {
            if (payload.timeout_seconds === undefined || payload.fallback_seconds === undefined ||
              Number(payload.fallback_seconds)>Number(payload.timeout_seconds)) throw new Error("invalid");
          }
          const enabled = categories.filter(key=>form.has(key));
          if (enabled.length) payload.categories = enabled;
          const presets:Data = {};
          for (const difficulty of difficulties) {
            const values = Object.values(fieldValues(form,presetInputs(difficulty))).map(Number);
            if (!values.length) continue;
            if (values.length !== 4 || values[0]>values[1] || values[2]>values[3]) throw new Error("invalid");
            presets[difficulty] = {reaction_ms:values.slice(0,2),accuracy:values.slice(2,4)};
          }
          if (Object.keys(presets).length) payload.presets = presets;
        }
        return {payload};
      },
    }}/>
}

function PolicyVersion({domain,row,current,t,writable}: {
  domain:Domain; row:Data; current:unknown; t:Localize; writable:boolean;
}) {
  const version = text(row.version);
  const preview = useResource(`/config/${domain}/${version}/preview`,true,current);
  const result = record(preview.data);
  const valid = result.valid === true && !preview.isFetching && !preview.error;
  const draft = row.status === "DRAFT";
  const publishable = draft && Number(version)>Number(current);
  return <section className="rr-subpanel">
    <h4>{t("version")} {version} · {t(text(row.status))}</h4>
    <QueryState query={preview} t={t}/>
    {preview.data !== undefined && <><p>{t(result.valid ? "validationPassed" : "CONFIG_INVALID")}</p>
      <DataTable items={records(result.changes)} columns={["key","before","after"]} t={t}/>
      {Array.isArray(result.errors) && result.errors.map(error=><p role="alert" key={text(error)}>{text(error)}</p>)}</>}
    {!publishable && draft && <p>{t("CONFIG_STALE_DRAFT")}</p>}
    {writable && valid && publishable && <MutationForm op={operation("/config/{domain}/{version}/publish","POST")}
      params={{domain,version}} title={t("publishPolicy")} t={t}/>}
    {writable && draft && <MutationForm op={operation("/config/{domain}/{version}/discard","POST")}
      params={{domain,version}} override={{reason}} title={t("discardDraft")} t={t}/>}
    {writable && valid && row.status === "SUPERSEDED" && <MutationForm op={operation("/config/{domain}/rollback","POST")}
      params={{domain}} title={t("rollbackPolicy")} override={{reason}} extraFields={{render:null,parse:()=>({to_version:Number(version)})}} t={t}/>}
  </section>;
}
