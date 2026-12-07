import { useState } from "react";
import { Button } from "@mzg/ui";
import { schemas } from "@mzg/shared/reflex-rush";
import { record, records, text, type Data } from "./client";
import { Campaigns, DevicePreview } from "./campaigns";
import { CountChart, Metrics, QueryState, canRead, useResource, type ManagementProps } from "./management";
import { DataTable, Display, MutationForm, operation, type Localize } from "./operation";
import { automations } from "./notification-contract";

function Delivery({ metrics, t }: { metrics:Data; t:Localize }) {
  const events = records(metrics.delivery);
  const byEvent = Object.entries(events.reduce<Record<string,number>>((totals,row) => {
    const key = text(row.event);
    totals[key] = (totals[key] ?? 0) + Number(row.count);
    return totals;
  },{})).map(([label,count])=>({label,count}));
  return <>
    <Metrics t={t} rows={[
      {label:"providerAccepted",value:metrics.sent}, {label:"inboxOpened",value:metrics.opened},
      ...["deviceDelivery","conversion","optOut","invalidTokens","reactivated"].map(label=>({label,value:null})),
    ]}/>
    <p className="rr-note">{t("deliverySemantics")}</p>
    <h4>{t("deliveryEvents")}</h4>
    <CountChart rows={byEvent} label="deliveryEvents" t={t}/>
    <DataTable items={events} columns={["kind","event","count"]} t={t}/>
    <h4>{t("devicePermissions")}</h4>
    <DataTable items={records(metrics.devices)} columns={["platform","permission","count"]} t={t}/>
  </>;
}

function NotificationOverview(props: ManagementProps) {
  const {t,allowed} = props;
  const readsSettings = canRead(props, "/notifications/settings");
  const readsMetrics = canRead(props, "/notifications/metrics");
  const readsCampaigns = canRead(props, "/notifications/campaigns");
  const mayStop = allowed(operation("/notifications/kill-switch","POST"));
  const settings = useResource("/notifications/settings",readsSettings);
  const campaigns = useResource("/notifications/campaigns",readsCampaigns);
  const [days,setDays] = useState("7");
  const metrics = useResource("/notifications/metrics?days="+days,readsMetrics);
  const policy = record(settings.data);
  const current = policy.kill_switch_active;
  const rows = records(campaigns.data);
  const sum = rows.reduce((total,row)=>total+Number(row.enqueued ?? 0),0);
  return <>
    {readsCampaigns && <section className="rr-subpanel">
      <h3>{t("campaignSummary")}</h3>
      <QueryState query={campaigns} t={t}/>
      {campaigns.data !== undefined && <Metrics t={t} rows={[
        {label:"listedCampaigns",value:rows.length},
        {label:"activeCampaigns",value:rows.filter(row=>row.status==="ACTIVE").length},
        {label:"queuedListed",value:sum},
      ]}/>}
    </section>}
    {readsSettings && <section className="rr-subpanel">
      <h3>{t("pushControls")}</h3><QueryState query={settings} t={t}/>
      {settings.data !== undefined && <>
        <p>{t("pushStop")} · <strong>{t(current === true ? "active" : "inactive")}</strong></p>
        <Display value={{worker_enabled:policy.worker_enabled,frequency:policy.frequency,
          quiet_hours_default_minutes:policy.quiet_hours_default_minutes,retention_days:policy.retention_days}} t={t}/>
        <p className="rr-note">{t("pushSafety")}</p>
        {mayStop && typeof current === "boolean" && <MutationForm key={String(current)}
          op={operation("/notifications/kill-switch","POST")} title={t(current ? "resumePush" : "stopPush")}
          override={{reason:schemas.KillSwitchDto.reason}} t={t}
          extraFields={{render:<p className="rr-note">{t(current ? "resumePushNote" : "stopPushNote")}</p>,parse:()=>({active:!current})}}/>}
      </>}
    </section>}
    {readsMetrics && <section className="rr-subpanel">
      <h3>{t("notificationAnalytics")}</h3>
      <label>{t("metricWindow")} <select value={days} onChange={event=>setDays(event.target.value)}>
        {["1","7","30","90"].map(key=><option key={key}>{key}</option>)}
      </select></label>
      <QueryState query={metrics} t={t}/>
      {metrics.data !== undefined && <Delivery metrics={record(metrics.data)} t={t}/>}
    </section>}
    {!readsSettings && !readsMetrics && !readsCampaigns && <p>{t("noAccess")}</p>}
  </>;
}

function Automations(props: ManagementProps) {
  const {t} = props;
  const readsSettings = canRead(props,"/notifications/settings");
  const readsMetrics = canRead(props,"/notifications/metrics");
  const settings = useResource("/notifications/settings",readsSettings);
  const metrics = useResource("/notifications/metrics?days=7",readsMetrics);
  const [selected,setSelected] = useState("");
  const policy = record(settings.data);
  const match = automations.find(item=>item.id === selected);
  if (!readsSettings && !readsMetrics) return <p>{t("noAccess")}</p>;
  const events = records(record(metrics.data).delivery).filter(row=>match?.kinds.includes(text(row.kind)));
  const enabled = policy.kill_switch_active === true || policy.worker_enabled === false ? t("workerStopped") : t("unavailable");
  return <>
    <p className="rr-note">{t("automationLimits")}</p>
    {readsSettings && <QueryState query={settings} t={t}/>}
    <DataTable t={t} columns={["automation","trigger","schedule","audience","enabled","lastExecution","nextExecution"]}
      items={automations.map(item => ({id:item.id,automation:t(item.id), trigger:t(item.id+"Trigger"),
        schedule:t(item.id+"Schedule"), audience:t(item.id+"Audience"),enabled,lastExecution:t("unavailable"),nextExecution:t("unavailable")}))}
      onOpen={row=>setSelected(text(row.id))}/>
    {match && <section className="rr-subpanel">
      <h3>{t(match.id)} · {t("automationDelivery")}</h3>
      {readsMetrics ? <><QueryState query={metrics} t={t}/>
        {metrics.data !== undefined && <DataTable items={events} columns={["kind","event","count"]} t={t}/>}</> :
        <p>{t("noAccess")}</p>}
    </section>}
  </>;
}

function Templates(props: ManagementProps) {
  const {t} = props;
  const allowed = canRead(props,"/notifications/templates");
  const query = useResource("/notifications/templates",allowed);
  const items = records(record(query.data).items);
  const [type,setType] = useState("");
  const [locale,setLocale] = useState<"en"|"tr">("en");
  const template = items.find(row=>row.type === type);
  const source = record(template?.text);
  const raw = text(source[locale]);
  const variables = [...new Set(Array.from(raw.matchAll(/\{(\w+)\}/g), match=>match[1]))];
  const values: Record<string,string> = {league:locale==="tr" ? "Altın" : "Gold", body:t("exampleBody")};
  const unknown = variables.some(key=>!Object.hasOwn(values,key));
  const rendered = raw.replace(/\{(\w+)\}/g, (token,key:string)=>Object.hasOwn(values,key) ? values[key].slice(0,160) : token);
  if (!allowed) return <p>{t("noAccess")}</p>;
  return <>
    <p className="rr-note">{t("templatesInfo")}</p>
    <QueryState query={query} t={t}/>
    {query.data !== undefined && <DataTable items={items}
      columns={["type","category","destination","push","version","ttl_seconds"]} t={t} onOpen={row=>setType(text(row.type))}/>}
    {template && <section className="rr-subpanel">
      <h3>{text(template.type)}</h3>
      <Display value={source} t={t}/>
      <p>{t("destination")} <strong>{t(text(template.destination))}</strong></p>
      <p className="rr-note">{t("deeplinkNote")}</p>
      <p>{t("templateVariables")} {variables.length ? variables.map(key=>`{${key}}`).join(", ") : "—"}</p>
      <div className="toolbar rr-tabs">{(["en","tr"] as const).map(key=><Button key={key} aria-pressed={locale===key} onClick={()=>setLocale(key)}>{key.toUpperCase()}</Button>)}</div>
      {unknown ? <p role="status">{t("templatePreviewUnavailable")}</p> : <DevicePreview message={{title:"Reflex Rush",body:rendered}} t={t}/>}
      {rendered.length > 240 && <p role="alert">{t("bodyLimit")}</p>}
    </section>}
  </>;
}

export function Notifications(props: ManagementProps) {
  const {t} = props;
  const [section,setSection] = useState("dashboard");
  const options = [
    ["dashboard", ["/notifications/settings","/notifications/metrics","/notifications/campaigns"]],
    ["campaigns", ["/notifications/campaigns"]],
    ["automations", ["/notifications/settings","/notifications/metrics"]],
    ["templates", ["/notifications/templates"]],
  ] as const;
  const available = options.filter(([,paths])=>paths.some(path=>canRead(props,path)));
  const current = available.some(([key])=>key===section) ? section : available[0]?.[0];
  if (!current) return <p>{t("noAccess")}</p>;
  return <>
    <nav aria-label={t("notifications")} className="toolbar rr-tabs">
      {available.map(([key])=><Button key={key} aria-pressed={current===key} onClick={()=>setSection(key)}>{t(key)}</Button>)}
    </nav>
    {current === "campaigns" ? <Campaigns {...props}/> : current === "automations" ? <Automations {...props}/> :
      current === "templates" ? <Templates {...props}/> : <NotificationOverview {...props}/>}
  </>;
}
