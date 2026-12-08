import { useState } from "react";
import { AlertTriangle, FileText, LayoutDashboard, MailOpen, Megaphone, OctagonX, ScrollText, Send, Settings, SkipForward, Smartphone, Zap } from "lucide-react";
import { Button } from "@mzg/ui";
import { Drawer, Kpi, KpiRow, Status, Tabs } from "./kit";
import { schemas } from "@mzg/shared/reflex-rush";
import { record, records, text, type Data } from "./client";
import { Campaigns, DevicePreview } from "./campaigns";
import { CountChart, QueryState, canRead, useResource, type ManagementProps } from "./management";
import { DataTable, Display, MutationForm, operation, type Localize } from "./operation";
import { automations } from "./notification-contract";

const hhmm = (minutes: unknown) => typeof minutes === "number" ?
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}` : "—";
const sumBy = (rows: Data[], key: string) => Object.entries(rows.reduce<Record<string, number>>((totals, row) => {
  const label = text(row[key]) || "—";
  totals[label] = (totals[label] ?? 0) + Number(row.count ?? 0);
  return totals;
}, {})).map(([label, count]) => ({label, count})).sort((x, y) => y.count - x.count);

function useNotificationData(props: ManagementProps, days = "7") {
  const readsSettings = canRead(props, "/notifications/settings");
  const readsMetrics = canRead(props, "/notifications/metrics");
  const readsCampaigns = canRead(props, "/notifications/campaigns");
  return {readsSettings, readsMetrics, readsCampaigns,
    settings: useResource("/notifications/settings", readsSettings),
    campaigns: useResource("/notifications/campaigns", readsCampaigns),
    metrics: useResource("/notifications/metrics?days=" + days, readsMetrics)};
}

function Lookback({ days, setDays, t }: { days: string; setDays: (value: string) => void; t: Localize }) {
  return <select aria-label={t("metricWindow")} value={days} onChange={event => setDays(event.target.value)}>
    {["1", "7", "30", "90"].map(key => <option key={key} value={key}>{t("lastDays").replace("{n}", key)}</option>)}</select>;
}

function EmergencyStop({ policy, may, t }: { policy: Data; may: boolean; t: Localize }) {
  const [open, setOpen] = useState(false);
  const current = policy.kill_switch_active;
  return <section className="rr-card rr-block">
    <header><AlertTriangle size={18} aria-hidden="true"/><div><h3>{t("pushStop")}</h3><p className="rr-note">{t("pushSafety")}</p></div>
      <Status value={current === true ? "STOPPED" : current === false ? "INACTIVE" : "UNKNOWN"} t={t}/></header>
    {may && typeof current === "boolean" && <div className="toolbar">
      <Button className={current ? "primary" : "danger"} onClick={() => setOpen(true)}><OctagonX size={16} aria-hidden="true"/> {t(current ? "resumePush" : "stopPush")}</Button></div>}
    {open && <Drawer title={t(current ? "resumePush" : "stopPush")} onClose={() => setOpen(false)} t={t}>
      <p className="rr-load-error" role="note">{t(current ? "resumePushNote" : "stopPushNote")}</p>
      <MutationForm key={String(current)} op={operation("/notifications/kill-switch","POST")} title={t(current ? "resumePush" : "stopPush")}
        override={{reason:schemas.KillSwitchDto.reason}} t={t} onSuccess={() => setOpen(false)}
        extraFields={{render:null,parse:()=>({active:!current})}}/>
    </Drawer>}
  </section>;
}

function Policy({ policy, t }: { policy: Data; t: Localize }) {
  const frequency = record(policy.frequency);
  const quiet = record(policy.quiet_hours_default_minutes);
  const retention = Array.isArray(policy.retention_days) ? policy.retention_days.join(", ") : text(policy.retention_days);
  return <section className="rr-card rr-block">
    <header><Settings size={18} aria-hidden="true"/><div><h3>{t("deliveryPolicy")}</h3></div>
      <Status value={policy.worker_enabled === false ? "DISABLED" : policy.worker_enabled === true ? "ENABLED" : "UNKNOWN"} t={t}/></header>
    <dl className="rr-pairs">{([
      ["dailyLimit", text(frequency.max_daily_reminders) || "—"], ["weeklyLimit", text(frequency.max_weekly_engagement) || "—"],
      ["minInterval", frequency.min_interval_hours === undefined ? "—" : t("hoursCount").replace("{n}", text(frequency.min_interval_hours))],
      ["quietHours", `${hhmm(quiet.start)}–${hhmm(quiet.end)}`], ["retentionDays", retention || "—"],
    ] as const).map(([key, value]) => <div key={key}><dt>{t(key)}</dt><dd>{value}</dd></div>)}</dl>
    <p className="rr-note">{t("policyDeployOnly")}</p>
  </section>;
}

function NotificationOverview(props: ManagementProps) {
  const {t, allowed} = props;
  const [days, setDays] = useState("7");
  const {readsSettings, readsMetrics, readsCampaigns, settings, campaigns, metrics} = useNotificationData(props, days);
  const policy = record(settings.data);
  const data = record(metrics.data);
  const events = records(data.delivery);
  const rows = records(campaigns.data);
  const measured = metrics.data !== undefined;
  if (!readsSettings && !readsMetrics && !readsCampaigns) return <p>{t("noAccess")}</p>;
  return <div className="rr-overview">
    <div className="rr-filter-row"><span className="rr-note">{t("deliverySemantics")}</span>{readsMetrics && <Lookback days={days} setDays={setDays} t={t}/>}</div>
    {readsMetrics && <QueryState query={metrics} t={t} title="notificationMetricsUnavailable"/>}
    <KpiRow>
      <Kpi icon={Megaphone} label="activeCampaigns" value={campaigns.data === undefined ? null : rows.filter(row => row.status === "ACTIVE").length} t={t}/>
      <Kpi icon={Send} label="providerAccepted" value={measured ? Number(data.sent ?? 0) : null} note="notDeviceDelivery" t={t}/>
      <Kpi icon={MailOpen} label="inboxOpened" value={measured ? Number(data.opened ?? 0) : null} t={t}/>
      <Kpi icon={SkipForward} label="skippedSends" value={measured ? events.filter(row => row.event === "SKIPPED").reduce((n, row) => n + Number(row.count ?? 0), 0) : null} t={t}/>
      <Kpi icon={Smartphone} label="deviceDelivery" value={null} note="deviceDeliveryNote" t={t}/>
    </KpiRow>
    {readsSettings && <QueryState query={settings} t={t} title="notificationSettingsUnavailable"/>}
    {settings.data !== undefined && <div className="rr-split">
      <Policy policy={policy} t={t}/>
      <EmergencyStop policy={policy} may={allowed(operation("/notifications/kill-switch","POST"))} t={t}/>
    </div>}
    {measured && <div className="rr-split">
      <section className="rr-card"><h3>{t("deliveryStatuses")}</h3><CountChart rows={sumBy(events, "event")} label="deliveryStatuses" t={t}/></section>
      <section className="rr-card"><h3>{t("notificationCategories")}</h3><CountChart rows={sumBy(events, "kind")} label="notificationCategories" t={t}/></section>
      <section className="rr-card"><h3>{t("devicePermissions")}</h3>
        <DataTable items={records(data.devices).map(row => ({...row, platform: t(text(row.platform)), permission: t(text(row.permission))}))} columns={["platform","permission","count"]} t={t}/></section>
    </div>}
  </div>;
}

function DeliveryLogs(props: ManagementProps) {
  const {t} = props;
  const [days, setDays] = useState("7");
  const [event, setEvent] = useState("SKIPPED");
  const {metrics} = useNotificationData(props, days);
  const events = records(record(metrics.data).delivery);
  const hasReasons = events.some(row => Object.hasOwn(row, "reason"));
  const shown = events.filter(row => !event || row.event === event);
  return <div className="rr-overview">
    <div className="rr-filter-row">
      <select aria-label={t("event")} value={event} onChange={item => setEvent(item.target.value)}>
        <option value="">{t("all")}</option>{[...new Set(events.map(row => text(row.event)))].map(key => <option key={key} value={key}>{t(key)}</option>)}</select>
      <Lookback days={days} setDays={setDays} t={t}/>
    </div>
    <QueryState query={metrics} t={t} title="notificationMetricsUnavailable"/>
    {metrics.data !== undefined && <>
      {!hasReasons && <p className="rr-note">{t("reasonsNotReported")}</p>}
      {hasReasons && <section className="rr-card"><h3>{t("skipReasons")}</h3><CountChart rows={sumBy(shown, "reason").map(row => ({...row, label: "reason_" + row.label}))} label="skipReasons" t={t}/></section>}
      <section className="rr-card">
        <DataTable t={t} columns={["kind", "event", ...(hasReasons ? ["reason"] : []), "count"]} items={shown.sort((x, y) => Number(y.count) - Number(x.count)).map(row =>
          ({kind: text(row.kind), event: <Status value={text(row.event)} t={t}/>, reason: row.reason ? t("reason_" + text(row.reason)) : "—", count: row.count}))}/>
      </section>
    </>}
  </div>;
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
  const [section,setSection] = useState("overview");
  const options = ([
    ["overview", LayoutDashboard, ["/notifications/settings","/notifications/metrics","/notifications/campaigns"]],
    ["campaigns", Megaphone, ["/notifications/campaigns"]],
    ["automations", Zap, ["/notifications/settings","/notifications/metrics"]],
    ["templates", FileText, ["/notifications/templates"]],
    ["deliveryLogs", ScrollText, ["/notifications/metrics"]],
  ] as const).filter(([, , paths])=>paths.some(path=>canRead(props,path)));
  const current = options.some(([key])=>key===section) ? section : options[0]?.[0];
  if (!current) return <p>{t("noAccess")}</p>;
  return <>
    <Tabs label="notifications" tabs={options.map(([key, icon]) => [key, icon])} value={current} onChange={setSection} t={t}/>
    {current === "campaigns" ? <Campaigns {...props}/> : current === "automations" ? <Automations {...props}/> :
      current === "templates" ? <Templates {...props}/> : current === "deliveryLogs" ? <DeliveryLogs {...props}/> : <NotificationOverview {...props}/>}
  </>;
}
