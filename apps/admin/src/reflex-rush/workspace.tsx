import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@mzg/ui";
import { operations, type Operation } from "@mzg/shared/reflex-rush";
import type { Language } from "../strings";
import { call, record, text } from "./client";
import { labels, sections, type Section } from "./labels";
import { Display, MutationForm, ReadOperation, errorText, operation, type Localize } from "./operation";
import { Analytics } from "./analytics";
import { Moderation } from "./moderation";
import { Integrity } from "./integrity";
import { Players } from "./players";
import { Seasons } from "./seasons";
import { Advertisements } from "./advertisements";
import { Bots, Matchmaking } from "./competition-ops";
import { Challenges } from "./managed-challenges";
import { Notifications } from "./notifications";
import { reflexRushHref } from "./navigation";
import "./workspace.css";

const grouped: Partial<Record<Section, string[]>> = {
  ranked: ["/ranked", "/leaderboards/", "/runs"], minigames: ["/minigames/", "/config/"],
  challenges: ["/challenges/"], bots: ["/bots"], economy: ["/economy"], purchases: ["/purchases"],
  analytics: ["/dashboard", "/ads/", "/minigames/", "/notifications/metrics"],
  moderation: ["/moderation/"], config: ["/config/"], audit: ["/audit"],
};
const notices: Partial<Record<Section, string>> = {
  duels: "duelsInfo", minigames: "gamesWarning",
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
      <strong>Reflex Rush</strong>
      <nav>{Object.entries(sections).map(([key, names]) =>
        <a key={key} aria-current={section === key ? "page" : undefined} href={reflexRushHref(key as Section)}>{names[index]}</a>)}</nav>
    </aside>
    <section className="panel rr-panel" aria-labelledby="rr-section">
      <div className="rr-heading"><h2 id="rr-section">{sections[section][index]}</h2>{role && <span className="status">{t("role")} · {role}</span>}</div>
      {notices[section] && <p className="rr-note">{t(notices[section])}</p>}
      {section === "purchases" && <a href="#purchases">{locale === "tr" ? "Studio Satın Almalar" : "Studio Purchases"}</a>}
      {access.isPending && <p role="status">{t("loading")}</p>}
      {access.error && <p role="alert">{errorText(access.error, t)} <Button onClick={() => void access.refetch()}>{t("retry")}</Button></p>}
      {access.data !== undefined && (section === "overview" ?
        <>
          <div className="rr-health"><h3>{t("health")}</h3><ReadOperation op={operation("/health")} t={t}/></div>
          <h3>{t("dashboard")}</h3><ReadOperation op={operation("/dashboard")} t={t}/>
        </> : section === "players" ? <Players t={t} allowed={allowed} permissions={permissions}/> :
        section === "seasons" ? <Seasons t={t} allowed={allowed} exceptional={permissions.includes("seasons.exceptional")}/> :
        section === "ads" ? <Advertisements t={t} allowed={allowed} permissions={permissions}/> :
        section === "bots" ? <Bots t={t} allowed={allowed} permissions={permissions}/> :
        section === "matchmaking" ? <Matchmaking t={t} allowed={allowed} permissions={permissions}/> :
        section === "challenges" ? <Challenges t={t} allowed={allowed} permissions={permissions}/> :
        section === "analytics" ? <Analytics t={t} allowed={allowed} permissions={permissions}/> :
        section === "moderation" ? <Moderation t={t} allowed={allowed} permissions={permissions}/> :
        section === "integrity" ? <Integrity t={t} allowed={allowed} permissions={permissions}/> :
        section === "notifications" ? <Notifications t={t} allowed={allowed} permissions={permissions}/> :
        section === "duels" ? <ReadOperation op={operation("/dashboard")} t={t}>{data =>
          <Display value={record(record(data).games).active_duels} t={t}/>}</ReadOperation> :
        <Operations key={section+"/"+destination} section={section} t={t} title={title} allowed={allowed} permissions={permissions}
          initialOperation={section==="minigames" && destination==="draft" ? "POST/config/{domain}/drafts" : ""}/>)}
    </section>
  </div>;
}
