import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Bell, Bot, CalendarRange, Coins, Cpu, LayoutGrid, Megaphone, Puzzle, ScrollText, Settings, ShieldAlert, ShieldCheck, ShoppingBag, Swords, Target, Trophy, Users, LifeBuoy, type LucideIcon } from "lucide-react";
import { Button } from "@mzg/ui";
import { operations, type Operation } from "@mzg/shared/reflex-rush";
import type { Language } from "../strings";
import { call, record, text } from "./client";
import { labels, sections, type Section } from "./labels";
import { Display, MutationForm, ReadOperation, errorText, operation, type Localize } from "./operation";
import { Analytics } from "./analytics";
import { Moderation } from "./moderation";
import { Support } from "./support";
import { Integrity } from "./integrity";
import { Players } from "./players";
import { Ranked } from "./ranked";
import { MiniGames } from "./minigames";
import { Seasons } from "./seasons";
import { Advertisements } from "./advertisements";
import { Bots, Matchmaking } from "./competition-ops";
import { Challenges } from "./managed-challenges";
import { Economy } from "./economy";
import { Purchases } from "./purchases";
import { AuditLogs } from "./audit";
import { Notifications } from "./notifications";
import { reflexRushHref } from "./navigation";
import "./workspace.css";

const grouped: Partial<Record<Section, string[]>> = {
  ranked: ["/ranked", "/leaderboards/", "/runs"], minigames: ["/config/"],
  challenges: ["/challenges/"], bots: ["/bots"], economy: ["/economy"], purchases: ["/purchases"],
  analytics: ["/dashboard", "/ads/", "/minigames/", "/notifications/metrics"],
  moderation: ["/moderation/"], support: ["/support/"], config: ["/config/"], audit: ["/audit"],
};
const notices: Partial<Record<Section, string>> = {
  duels: "duelsInfo",
  economy: "economyInfo", purchases: "purchasesInfo",
};
const operationLabels: Record<string, [string, string]> = {
  "/ranked": ["Ranked rules", "Dereceli oyun kuralları"], "/leaderboards/global": ["Global leaderboard", "Küresel liderlik tablosu"],
  "/leaderboards/refresh": ["Refresh leaderboards", "Liderlik tablolarını yenile"], "/runs": ["Ranked runs", "Dereceli koşular"],
  "/runs/{id}": ["Run detail", "Koşu ayrıntısı"], "/runs/{id}/review": ["Review run", "Koşuyu incele"],
  "/runs/{id}/invalidate": ["Invalidate run", "Koşuyu geçersiz kıl"], "/bots": ["Bot summary", "Bot özeti"],
  "/bots/list": ["Bot list", "Bot listesi"], "/bots/{id}": ["Bot detail", "Bot ayrıntısı"],
  "/challenges/daily": ["Daily challenge history", "Günlük meydan okuma geçmişi"],
  "/challenges/daily/preview": ["Preview a daily challenge", "Günlük meydan okumayı önizle"],
  "/minigames/metrics": ["Mini-game performance", "Mini oyun performansı"], "/ads/metrics": ["Rewarded ad metrics", "Ödüllü reklam metrikleri"],
  "/config/{domain}": ["Configuration history", "Yapılandırma geçmişi"], "/config/{domain}/drafts": ["Create configuration draft", "Yapılandırma taslağı oluştur"],
  "/config/{domain}/{version}/preview": ["Preview configuration changes", "Yapılandırma değişikliklerini önizle"],
  "/config/{domain}/{version}/publish": ["Publish configuration", "Yapılandırmayı yayınla"],
  "/config/{domain}/{version}/discard": ["Discard configuration draft", "Yapılandırma taslağını kaldır"],
  "/config/{domain}/rollback": ["Roll back configuration", "Yapılandırmayı geri al"],
  "/economy": ["Economy rules", "Ekonomi kuralları"], "/economy/transactions": ["Economy ledger", "Ekonomi defteri"],
  "/economy/cosmetics": ["Cosmetic catalog", "Kozmetik kataloğu"], "/economy/cosmetics/{id}": ["Edit cosmetic", "Kozmetiği düzenle"],
  "/purchases": ["Reflex Rush purchases", "Reflex Rush satın almaları"], "/purchases/{id}": ["Purchase detail", "Satın alma ayrıntısı"],
  "/purchases/reconciliation": ["Reconciliation", "Mutabakat"], "/notifications/settings": ["Settings", "Ayarlar"],
  "/notifications/templates": ["Templates", "Şablonlar"], "/notifications/campaigns": ["Campaigns", "Kampanyalar"],
  "POST /notifications/campaigns": ["Create campaign", "Kampanya oluştur"],
  "/notifications/campaigns/{id}/preview": ["Campaign preview", "Kampanya önizleme"],
  "/notifications/campaigns/{id}/test": ["Send to test player", "Test oyuncusuna gönder"],
  "/notifications/campaigns/{id}/status": ["Change campaign status", "Kampanya durumunu değiştir"],
  "/notifications/kill-switch": ["Notification kill switch", "Bildirimleri acil durdur"],
  "/notifications/metrics": ["Notification metrics", "Bildirim metrikleri"],
  "/moderation/reports": ["Reports", "Şikâyetler"], "/moderation/reports/{id}": ["Report detail", "Şikâyet ayrıntısı"],
  "PATCH /moderation/reports/{id}": ["Update report", "Şikâyeti güncelle"], "/moderation/reports/{id}/notes": ["Add report note", "Şikâyet notu ekle"],
  "/moderation/appeals": ["Appeals", "İtirazlar"], "/moderation/suspensions/{id}/appeal": ["Record appeal", "İtirazı kaydet"],
  "/moderation/suspensions/{id}/appeal-decision": ["Decide appeal", "İtirazı karara bağla"],
  "/audit": ["Audit log", "Denetim kaydı"], "/dashboard": labels.dashboard,
};

function Operations({ section, t, title, allowed, permissions, initialOperation = "" }: {
  section: Section; t: Localize; title: (op: Operation) => string; allowed: (op: Operation) => boolean; permissions: string[]; initialOperation?: string;
}) {
  const [selected, setSelected] = useState(initialOperation);
  const domain = section === "minigames" ? section : undefined;
  const ops = operations.filter(op => grouped[section]?.some(prefix => prefix.endsWith("/") ? op.path.startsWith(prefix)
    : op.path === prefix || op.path.startsWith(prefix + "/"))).filter(allowed).filter(op => {
    if (!op.path.startsWith("/config/") || op.method === "GET") return true;
    return domain ? permissions.includes(`liveconfig.${domain}.write`) :
      ["minigames", "flags"].some(value => permissions.includes(`liveconfig.${value}.write`));
  });
  const current = ops.find(op => op.method + op.path === selected) ?? ops[0];
  if (!current) return <p>{t("noAccess")}</p>;
  const params: Record<string, string> = domain && current.path.includes("{domain}") ? {domain} : {};
  return <>
    <label className="rr-operation-picker">{t("ops")}
      <select value={current.method + current.path} onChange={event => setSelected(event.target.value)}>
        {ops.map(op => <option key={op.method + op.path} value={op.method + op.path}>{title(op)}</option>)}
      </select>
    </label>
    {current.method === "GET" ? <ReadOperation key={current.path} op={current} params={params} t={t}/> :
      <MutationForm key={current.method + current.path} title={title(current)} op={current} params={params} t={t}
        domains={["minigames", "flags"].filter(value => permissions.includes(`liveconfig.${value}.write`))}/>}
  </>;
}

const navGroups: [[string, string], Section[]][] = [
  [["General", "Genel"], ["overview", "players", "seasons", "ranked", "duels"]],
  [["Game", "Oyun"], ["minigames", "matchmaking", "challenges", "bots"]],
  [["Business", "İş"], ["economy", "purchases", "ads"]],
  [["Operations", "Operasyon"], ["support", "notifications", "analytics", "moderation", "integrity", "config", "audit"]],
];
const navIcons: Record<Section, LucideIcon> = {
  overview: LayoutGrid, players: Users, seasons: CalendarRange, ranked: Trophy, duels: Swords,
  minigames: Puzzle, matchmaking: Bot, challenges: Target, bots: Cpu,
  economy: Coins, purchases: ShoppingBag, ads: Megaphone,
  notifications: Bell, analytics: BarChart3, moderation: ShieldAlert, support: LifeBuoy, integrity: ShieldCheck, config: Settings, audit: ScrollText,
};
const ranges = [1, 7, 30, 90];

function Overview({ t, index }: { t: Localize; index: number }) {
  const [days, setDays] = useState(7);
  // Dates are recomputed per range only, so the query key stays stable between renders.
  const [to] = useState(() => new Date().toISOString());
  const from = new Date(Date.parse(to) - days * 86_400_000).toISOString();
  const health = useQuery({queryKey: ["rr", "/health"], queryFn: () => call("/health")});
  const dashboard = useQuery({queryKey: ["rr", "/dashboard", days], queryFn: () => call(`/dashboard?from=${from}&to=${to}`)});
  const refresh = () => { void health.refetch(); void dashboard.refetch(); };
  return <div className="rr-overview">
    <div className="toolbar">
      <select aria-label={t("range")} value={days} onChange={event => setDays(Number(event.target.value))}>
        {ranges.map(value => <option key={value} value={value}>{index ? `Son ${value} gün` : `Last ${value} days`}</option>)}
      </select>
      <Button aria-label={t("retry")} onClick={refresh}>↻</Button>
    </div>
    <section className="rr-card">
      <h3>{t("health")}</h3>
      {health.error ? <p role="alert">{errorText(health.error, t)}</p> : health.data === undefined ? <p role="status">{t("loading")}</p> :
        <div className="rr-health-grid">{Object.entries(record(health.data)).map(([key, value]) => {
          const state = typeof value === "object" ? text(record(value).status) : text(value);
          return <div key={key}><span>{t(key)}</span>
            <strong className={/^(ok|healthy|up|true|running)$/i.test(state) ? "rr-good" : "rr-bad"}>{state || "—"}</strong></div>;
        })}</div>}
    </section>
    {dashboard.error && <p role="alert">{errorText(dashboard.error, t)}</p>}
    {dashboard.isPending && <p role="status">{t("loading")}</p>}
    {Object.entries(record(dashboard.data)).map(([group, value]) =>
      <section key={group} className="rr-card"><h3>{t(group)}</h3>
        {value && typeof value === "object" && !Array.isArray(value) ? <div className="rr-metrics">
          {Object.entries(record(value)).map(([key, item]) => <div key={key}><span>{t(key)}</span><Display value={item} t={t}/></div>)}
        </div> : <Display value={value} t={t}/>}
      </section>)}
  </div>;
}

export default function ReflexRushWorkspace({ locale, hash }: { locale: Language; hash: string }) {
  const index = locale === "tr" ? 1 : 0;
  const t: Localize = key => labels[key]?.[index] ?? sections[key as Section]?.[index] ?? key.replaceAll("_", " ");
  const [, , raw, destination] = hash.split("/");
  const section: Section = Object.hasOwn(sections, raw) ? raw as Section : "overview";
  const access = useQuery({queryKey: ["rr", "permissions"], queryFn: () => call("/me/permissions")});
  const profile = record(access.data);
  const permissions = Array.isArray(profile.permissions) ? profile.permissions.map(text) : [];
  const role = text(profile.role);
  const allowed = (op: Operation) => op.roles.includes(role) && permissions.includes(op.permission);
  const title = (op: Operation) => (operationLabels[op.method + " " + op.path] ?? operationLabels[op.path])?.[index] ?? op.path;

  return <div className="rr-workspace">
    <aside className="rr-sidebar" aria-label="Reflex Rush">
      <strong className="rr-brand"><span aria-hidden="true">◆</span>Reflex Rush</strong>
      <nav>{navGroups.map(([group, keys]) => <div key={group[0]} className="rr-nav-group"><small>{group[index]}</small>
        {keys.map(key => { const Icon = navIcons[key]; return <a key={key} aria-current={section === key ? "page" : undefined} href={reflexRushHref(key)}>
          <Icon size={18} aria-hidden="true"/>{sections[key][index]}</a>; })}
      </div>)}</nav>
    </aside>
    <section className="panel rr-panel" aria-labelledby="rr-section">
      <div className="rr-heading"><h2 id="rr-section">{sections[section][index]}</h2>{role && <span className="status">{t("role")} · {role}</span>}</div>
      {notices[section] && <p className="rr-note">{t(notices[section])}</p>}
      {access.isPending && <p role="status">{t("loading")}</p>}
      {access.error && <p role="alert">{errorText(access.error, t)} <Button onClick={() => void access.refetch()}>{t("retry")}</Button></p>}
      {access.data !== undefined && (section === "overview" ?
<Overview t={t} index={index}/> : section === "players" ? <Players t={t} allowed={allowed} permissions={permissions}/> :
        section === "ranked" ? <Ranked t={t} allowed={allowed}/> :
        section === "minigames" ? <MiniGames t={t} allowed={allowed} initialTab={destination === "draft" ? "configuration" : undefined} configuration={
          <Operations key={"minigames/"+destination} section="minigames" t={t} title={title} allowed={allowed} permissions={permissions}
            initialOperation={destination==="draft" ? "POST/config/{domain}/drafts" : ""}/>}/> :
        section === "seasons" ? <Seasons t={t} allowed={allowed} exceptional={permissions.includes("seasons.exceptional")}/> :
        section === "ads" ? <Advertisements t={t} allowed={allowed} permissions={permissions}/> :
        section === "economy" ? <Economy t={t} allowed={allowed} permissions={permissions}/> :
        section === "audit" ? <AuditLogs t={t} allowed={allowed} permissions={permissions}/> :
        section === "purchases" ? <Purchases t={t} allowed={allowed} permissions={permissions}/> :
        section === "bots" ? <Bots t={t} allowed={allowed} permissions={permissions}/> :
        section === "matchmaking" ? <Matchmaking t={t} allowed={allowed} permissions={permissions}/> :
        section === "challenges" ? <Challenges t={t} allowed={allowed} permissions={permissions}/> :
        section === "analytics" ? <Analytics t={t} allowed={allowed} permissions={permissions}/> :
        section === "support" ? <Support t={t} allowed={allowed} permissions={permissions}/> :
        section === "moderation" ? <Moderation t={t} allowed={allowed} permissions={permissions}/> :
        section === "integrity" ? <Integrity t={t} allowed={allowed} permissions={permissions}/> :
        section === "notifications" ? <Notifications t={t} allowed={allowed} permissions={permissions}/> :
        section === "duels" ? <ReadOperation op={operation("/dashboard")} t={t}>{data =>
          <Display value={record(record(data).games).active_duels} t={t}/>}</ReadOperation> :
        <Operations key={section+"/"+destination} section={section} t={t} title={title} allowed={allowed} permissions={permissions}
          />)}
    </section>
  </div>;
}
