import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@mzg/ui";
import { Drawer } from "./kit";
import { schemas } from "@mzg/shared/reflex-rush";
import { record, records, text, type Data } from "./client";
import { canRead, QueryState, useResource, type ManagementProps } from "./management";
import { DataTable, Display, MutationForm, operation, type Localize } from "./operation";
import { campaignPayload, destinations, transitions } from "./notification-contract";

type Locale = "en" | "tr";
type Message = {title:string;body:string};

export function DevicePreview({ message, t }: {message: Message; t: Localize}) {
  const [platform,setPlatform] = useState("android");
  return <div className="rr-device-preview">
    <div className="toolbar rr-tabs">{["android","ios"].map(key => <Button key={key} type="button"
      aria-pressed={platform === key} onClick={()=>setPlatform(key)}>{key === "android" ? "Android" : "iOS"}</Button>)}</div>
    <article className={`rr-phone rr-phone-${platform}`} aria-label={t("devicePreview")}>
      <small>Reflex Rush</small>
      <strong>{message.title || "—"}</strong>
      <span>{message.body || "—"}</span>
    </article>
  </div>;
}

function Wizard({ t, onSaved }: { t:Localize; onSaved:(data:unknown)=>void }) {
  const [step,setStep] = useState(0);
  const [locale,setLocale] = useState<Locale>("en");
  const [copy,setCopy] = useState<Record<string,string>>({});
  const update = (key:string,value:string) => setCopy(previous=>({...previous,[key]:value}));
  return <MutationForm op={operation("/notifications/campaigns","POST")} title={t("createCampaign")}
    t={t} override={{}} onSuccess={onSaved}
    extraFields={{parse:campaignPayload, render:<>
      <nav className="toolbar rr-tabs" aria-label={t("createCampaign")}>
        {["messageStep","audienceStep","scheduleStep"].map((key,index)=><Button key={key} type="button"
          aria-pressed={step === index} onClick={()=>setStep(index)}>{t(key)}</Button>)}
      </nav>
      <div hidden={step !== 0} className="rr-wizard-step">
        <label>{t("campaignName")}<input name="name" maxLength={80} autoComplete="off"/></label>
        <div className="form-grid">
          {(["en","tr"] as const).map(language => <fieldset key={language}><legend>{language.toUpperCase()}</legend>
            <label>{t("title_"+language)}<input name={"title_"+language} maxLength={80}
              value={copy["title_"+language] ?? ""} onChange={e=>update("title_"+language,e.target.value)}/></label>
            <label>{t("body_"+language)}<textarea name={"body_"+language} maxLength={240} rows={3}
              value={copy["body_"+language] ?? ""} onChange={e=>update("body_"+language,e.target.value)}/></label>
            <small>{(copy["body_"+language] ?? "").length} / 240</small>
          </fieldset>)}
        </div>
        <div className="toolbar rr-tabs">{(["en","tr"] as const).map(key=><Button key={key} type="button"
          aria-pressed={locale === key} onClick={()=>setLocale(key)}>{key.toUpperCase()}</Button>)}</div>
        <DevicePreview t={t} message={{title:copy["title_"+locale] ?? "",body:(copy["body_"+locale] ?? "").slice(0,160)}}/>
        <p className="rr-note">{t("bodyLimit")}</p>
      </div>
      <div hidden={step !== 1} className="rr-wizard-step">
        <p className="rr-note">{t("audienceRules")}</p>
        <div className="rr-choice-grid">{["android","ios","en","tr"].map(key => <label className="check" key={key}>
          <input name={(["en","tr"].includes(key) ? "locales_" : "platforms_")+key} type="checkbox"/>{t(key)}
        </label>)}</div>
        <div className="form-grid">
          {["inactive_days_min","active_within_days"].map(key=><label key={key}>{t(key)}
            <input name={key} type="number" min={0} max={365}/></label>)}
          <label>{t("min_app_version")}<input name="min_app_version" placeholder="1.0.7"/></label>
        </div>
      </div>
      <div hidden={step !== 2} className="rr-wizard-step">
        <div className="form-grid">
          <label>{t("destination")}<select name="destination">{destinations.map(key=><option value={key} key={key}>{t(key)}</option>)}</select></label>
          <label>{t("scheduleUtc")}<input type="datetime-local" name="scheduled_at"/></label>
        </div>
        <p className="rr-note">{t("draftBehavior")}</p>
      </div>
    </>}}/>;
}

function CampaignDetail({ row, props }: {row:Data; props:ManagementProps}) {
  const {t,allowed} = props;
  const id = text(row.id), state = text(row.status);
  const path = "/notifications/campaigns/" + encodeURIComponent(id);
  const previewAllowed = canRead(props, "/notifications/campaigns/{id}/preview");
  const preview = useResource(path + "/preview", false, state);
  const [locale,setLocale] = useState<Locale>("en");
  const updated = record(preview.data);
  const message = record(updated[locale]);
  const actions = transitions[state] ?? [];
  const mayTransition = allowed(operation("/notifications/campaigns/{id}/status","POST"));
  const validPreview = preview.isSuccess && !preview.isFetching && typeof updated.audience === "number";
  const previewFresh = () => validPreview && Date.now() - preview.dataUpdatedAt <= 300_000;
  return <section className="rr-subpanel">
    <h3>{text(row.name)} <span className="status">{t(state)}</span></h3>
    <dl className="rr-data">
      <div><dt>{t("scheduledAt")}</dt><dd>{text(row.scheduledAt) || "—"}</dd></div>
      <div><dt>{t("destination")}</dt><dd>{t(text(row.destination))}</dd></div>
      <div><dt>{t("queuedPlayers")}</dt><dd>{text(row.enqueued) || "—"}</dd></div>
      <div><dt>{t("activatedAt")}</dt><dd>{text(row.activatedAt) || "—"}</dd></div>
      <div><dt>{t("completedAt")}</dt><dd>{text(row.completedAt) || "—"}</dd></div>
    </dl>
    <details><summary>{t("audienceStep")}</summary><Display value={row.audience} t={t}/></details>
    {previewAllowed && <div className="rr-form">
      <div><Button onClick={()=>void preview.refetch()} disabled={preview.isFetching}>{t("previewAudience")}</Button></div>
      {preview.fetchStatus !== "idle" || preview.isError ? <QueryState query={preview} t={t}/> : null}
      {validPreview && <>
        <p><strong>{text(updated.audience)}</strong> · {t("estimatedAudience")}</p>
        <p className="rr-note">{t("estimatedAudienceNote")}</p>
        <div className="toolbar rr-tabs">{(["en","tr"] as const).map(key=><Button key={key} aria-pressed={locale === key}
          onClick={()=>setLocale(key)}>{key.toUpperCase()}</Button>)}</div>
        <DevicePreview message={{title:text(message.title),body:text(message.body)}} t={t}/>
      </>}
    </div>}
    {allowed(operation("/notifications/campaigns/{id}/test","POST")) &&
      <MutationForm op={operation("/notifications/campaigns/{id}/test","POST")} params={{id}} title={t("testDevice")} t={t}
        override={{player_id:{...schemas.CampaignTestDto.player_id,pattern:"^[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$"}}}
        extraFields={{parse:()=>({}),render:<p className="rr-note">{t("testDeviceNote")}</p>}}/>}
    {mayTransition && actions.filter(action=>action !== "ACTIVE" || validPreview).map(action =>
      <MutationForm key={action === "ACTIVE" ? action+preview.dataUpdatedAt : action}
        op={operation("/notifications/campaigns/{id}/status","POST")} params={{id}}
        title={t("transition_"+action)} t={t}
        expected={action === "ACTIVE" ? text(row.name) : undefined}
        beforeConfirm={action === "ACTIVE" ? previewFresh : undefined}
        override={{reason:schemas.CampaignTransitionDto.reason,
          ...(action === "ACTIVE" && {confirm:{...schemas.CampaignTransitionDto.confirm,required:true}})}}
        extraFields={{parse:()=> {
          if (action === "ACTIVE" && !previewFresh()) throw new Error("previewExpired");
          return {status:action};
        },render:action === "ACTIVE" ? <p>{t("activationReview")}</p> : null}}/>)}
    {mayTransition && actions.includes("ACTIVE") && !validPreview && <p className="rr-note">{t("activationNeedsPreview")}</p>}
    <p className="rr-note">{t("campaignLimits")}</p>
  </section>;
}

export function Campaigns(props: ManagementProps) {
  const {t,allowed} = props;
  const mayList = canRead(props,"/notifications/campaigns");
  const mayCreate = allowed(operation("/notifications/campaigns","POST"));
  const list = useResource("/notifications/campaigns",mayList);
  const [status,setStatus] = useState("");
  const [name,setName] = useState("");
  const [selected,setSelected] = useState("");
  const [creating,setCreating] = useState(false);
  if (!mayList) return <p>{t("noAccess")}</p>;
  const rows = records(list.data);
  const campaign = rows.find(row=>row.id === selected);
  return <>
    <div className="toolbar rr-toolbar-split"><h3>{t("campaignHistory")}</h3>
      <Button disabled={list.isFetching} onClick={()=>void list.refetch()}>{t("refreshData")}</Button>
      {mayCreate && <Button className="primary" onClick={()=>setCreating(true)}><Plus size={16} aria-hidden="true"/> {t("createCampaign")}</Button>}
    </div>
    {creating && <Drawer title={t("createCampaign")} onClose={()=>setCreating(false)} t={t}>
      <Wizard t={t} onSaved={value=>{setCreating(false);setSelected(text(record(value).id));}}/></Drawer>}
    <div className="toolbar">
      <label>{t("campaignName")} <input value={name} onChange={event=>setName(event.target.value)}/></label>
      <label>{t("status")} <select value={status} onChange={event=>setStatus(event.target.value)}>
        <option value="">{t("allStatuses")}</option>
        {["DRAFT","SCHEDULED","ACTIVE","PAUSED","COMPLETED","CANCELLED"].map(key=><option key={key} value={key}>{t(key)}</option>)}
      </select></label>
    </div>
    <QueryState query={list} t={t}/>
    {list.data !== undefined && <DataTable items={rows.filter(row=>(!status || status===row.status) &&
      text(row.name).toLocaleLowerCase().includes(name.trim().toLocaleLowerCase()))}
      columns={["name","status","scheduledAt","enqueued","createdAt"]} onOpen={row=>setSelected(text(row.id))} t={t}/>}
    {campaign && <CampaignDetail key={text(campaign.id)+":"+text(campaign.status)} row={campaign} props={props}/>}
  </>;
}
