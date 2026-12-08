import { useState } from "react";
import { Button } from "@mzg/ui";
import { operations, playerSections, schemas, type Operation } from "@mzg/shared/reflex-rush";
import { record, records, text, type Data } from "./client";
import { DataTable, Display, MutationForm, ReadOperation, operation, type Localize } from "./operation";

const playerColumns = ["username", "account", "created_at", "last_active_at", "league", "status", "level", "total_xp", "sc_balance", "rating_points"];
const tabLabels: Record<string, string> = { details: "overview", cosmetics: "inventory", friends: "friendsTab", duels: "duels" };

export function Players({ t, allowed, permissions }: { t: Localize; allowed: (op: Operation) => boolean; permissions: string[] }) {
  const [selected, setSelected] = useState("");
  const [tab, setTab] = useState("details");
  const [directory, setDirectory] = useState("/players");
  const open = (id: string) => {
    setSelected(id);
    setTab(directory.endsWith("deletion-requests") ? "deletion-review" : "details");
  };
  if (!allowed(operation("/players"))) return <p>{t("noAccess")}</p>;
  const table = <ReadOperation key={directory} op={operation(directory)} t={t}>{data =>
    <DataTable items={records(record(data).items).map(row => directory === "/players" ? {...row,
      username: <span className="rr-player"><span aria-hidden="true">{text(row.username || "?")[0].toUpperCase()}</span>
        <span>{text(row.username || row.display_name) || "—"}<small>{text(row.public_code)}</small></span></span>,
      league: row.league ? <span className="rr-badge">{text(row.league)}</span> : "—",
      status: <span className={"rr-badge rr-status-" + text(row.status)}>{text(row.status)}</span>} : row)} t={t}
      columns={directory === "/players" ? playerColumns : undefined}
      onOpen={directory === "/bots/list" ? undefined : row => open(text(row.id))}/>}
  </ReadOperation>;
  if (!selected) return <>
    <div className="toolbar rr-tabs">
      {["/players", "/players/deletion-requests", "/bots/list"].filter(path => allowed(operation(path))).map(path =>
        <Button key={path} aria-pressed={directory === path} onClick={() => setDirectory(path)}>{t(path.split("/").at(-1)!)}</Button>)}
    </div>
    {directory === "/bots/list" && <p className="rr-note">{t("botsSynthetic")}</p>}
    {table}
  </>;
  const sections = playerSections.filter(section =>
    (section !== "purchases" || permissions.includes("purchases.read")) &&
    (section !== "moderation" || permissions.includes("moderation.read")));
  return <ReadOperation key={selected} op={operation("/players/{id}")} params={{id: selected}} t={t}>{result =>
    <PlayerDetail player={record(result)} id={selected} sections={sections} t={t} allowed={allowed} permissions={permissions}
      initialTab={tab === "deletion-review" ? "management" : "overview"} onBack={() => setSelected("")}/>}
  </ReadOperation>;
}

// Main tabs group the former per-section tabs; every section stays reachable as a sub-tab.
const mainTabs: Record<string, string[]> = {
  overview: [], gameplay: ["progression", "ranked", "seasons", "games"], economy: ["wallet", "cosmetics", "purchases"],
  social: ["friends", "duels"], activity: ["devices", "notifications"], management: ["moderation", "ops"],
};
const cards: [string, string[]][] = [
  ["profile", ["username", "display_name", "account", "public_profile"]],
  ["accountStatus", ["status", "created_at", "last_login_at", "last_active_at", "recovery_email", "email_verified"]],
  ["gameRanking", ["league", "rating_points", "highest_rating_points", "highest_league", "level", "total_xp", "total_matches", "best_score"]],
  ["privacy", ["friend_requests_enabled", "duel_invites_enabled", "allow_friend_requests", "allow_duel_invites", "is_synthetic"]],
];
const summary = ["sc_balance", "rating_points", "league", "total_matches"];
const has = (value: unknown) => value !== undefined && value !== null && value !== "";

function PlayerDetail({ player, id, sections, t, allowed, permissions, initialTab, onBack }: {
  player: Data; id: string; sections: string[]; t: Localize; allowed: (op: Operation) => boolean; permissions: string[];
  initialTab: string; onBack: () => void;
}) {
  const [tab, setTab] = useState(initialTab);
  const [sub, setSub] = useState(initialTab === "management" ? "ops" : "");
  const [action, setAction] = useState(initialTab === "management" ? "/players/{id}/deletion-review" : "");
  const visible = (name: string) => name === "ops" || ["friends", "duels"].includes(name) ? sections.includes("social") || name === "ops" : sections.includes(name);
  const subs = mainTabs[tab].filter(visible);
  const current = subs.includes(sub) ? sub : subs[0];
  const known = new Set([...cards.flatMap(([, keys]) => keys), ...summary, "id", "public_code"]);
  const technical = Object.fromEntries(Object.entries(player).filter(([key]) => !known.has(key)));
  const status = text(player.status);
  const actions = operations.filter(op => op.method === "POST" && op.path.startsWith("/players/{id}/") && allowed(op)).filter(op => {
    if (op.path.endsWith("/deletion-review")) return status === "deleting";
    if (op.path.endsWith("/unsuspend")) return status === "suspended";
    if (op.path.endsWith("/suspend")) return status === "active";
    return true;
  });
  const copy = (value: string) => void navigator.clipboard?.writeText(value);
  const name = text(player.username || player.display_name) || "—";
  return <div className="rr-player-detail">
    <header className="rr-player-head">
      <Button aria-label={t("back")} onClick={onBack}>←</Button>
      <span className="rr-avatar" aria-hidden="true">{name[0].toUpperCase()}</span>
      <div><h3>{name} {status && <span className={"rr-badge rr-status-" + status}>{t(status)}</span>}</h3>
        <small>ID <span className="rr-id">{id}</span> <button type="button" className="rr-copy" aria-label="Copy ID" onClick={() => copy(id)}>⧉</button>
          {has(player.public_code) && <> · {t("public_code")} {text(player.public_code)} <button type="button" className="rr-copy"
            aria-label="Copy friend code" onClick={() => copy(text(player.public_code))}>⧉</button></>}</small></div>
      {actions.length > 0 && <details className="rr-actions"><summary>{t("actions")}</summary><div role="menu">
        {actions.map(op => <button key={op.path} type="button" role="menuitem" className={op.path.endsWith("/suspend") ? "rr-danger" : ""}
          onClick={event => { setTab("management"); setSub("ops"); setAction(op.path); event.currentTarget.closest("details")?.removeAttribute("open"); }}>
          {t(op.path.split("/").at(-1)!)}</button>)}
      </div></details>}
    </header>
    <div className="rr-summary">{summary.filter(key => has(player[key])).map(key =>
      <div key={key}><span>{t(key)}</span><strong>{key === "league" ? <span className="rr-badge">{text(player[key])}</span> : <Display value={player[key]} t={t}/>}</strong></div>)}</div>
    <nav className="toolbar rr-tabs" aria-label={t("details")}>{Object.keys(mainTabs).map(name =>
      <Button key={name} aria-pressed={name === tab} onClick={() => { setTab(name); setSub(""); }}>{t(name === "activity" ? "activityTab" : name)}</Button>)}</nav>
    {subs.length > 1 && <nav className="toolbar rr-tabs rr-subtabs" aria-label={t(tab)}>{subs.map(name =>
      <Button key={name} aria-pressed={name === current} onClick={() => setSub(name)}>{t(tabLabels[name] ?? name)}</Button>)}</nav>}
    {tab === "overview" ? <>
      <div className="rr-player-cards">{cards.map(([title, keys]) => {
        const rows = keys.filter(key => has(player[key]));
        return rows.length > 0 && <section key={title} className="rr-card"><h3>{t(title)}</h3><dl className="rr-rows">
          {rows.map(key => <div key={key}><dt>{t(key)}</dt><dd><Display value={player[key]} t={t}/></dd></div>)}</dl></section>;
      })}</div>
      {Object.keys(technical).length > 0 && <details className="rr-card"><summary>{t("technical")}</summary><Display value={technical} t={t}/></details>}
    </> : current === "friends" || current === "duels" ? <ReadOperation key={current} op={operation("/players/{id}/{section}")}
        params={{id, section: "social"}} t={t}>{data => {
          const { duels, ...friends } = record(data);
          return <Display value={current === "duels" ? duels : friends} t={t}/>;
        }}</ReadOperation> :
      current === "ops" ? <div className="rr-commands">
        {action && <Button onClick={() => setAction("")}>{t("allActions")}</Button>}
        {actions.filter(op => !action || op.path === action).map(op => {
          const fields = schemas[op.body ?? ""];
          const override = op.body === "WalletAdjustDto" && !permissions.includes("economy.correct")
            ? { ...fields, kind: { ...fields.kind, enum: ["GRANT"] }, amount: { ...fields.amount, minimum: 1 } }
            : op.body === "SuspendDto" && !permissions.includes("players.suspend.permanent")
              ? { ...fields, kind: { ...fields.kind, enum: ["TEMPORARY"] } } : undefined;
          return <MutationForm key={op.path} op={op} params={{id}} open={op.path === action} title={t(op.path.split("/").at(-1)!)} override={override} t={t}/>;
        })}
      </div> :
      current ? <ReadOperation key={current} op={operation("/players/{id}/{section}")} params={{id, section: current}} t={t}/> :
      <p>{t("noAccess")}</p>}
  </div>;
}
