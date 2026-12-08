import { useState } from "react";
import { Button } from "@mzg/ui";
import { schemas, type Operation } from "@mzg/shared/reflex-rush";
import { record, records, text, type Data } from "./client";
import { DataTable, Display, MutationForm, ReadOperation, operation, type Localize } from "./operation";

// shortcut: the /ranked payload has no published schema, so versions and leagues are found by key pattern; pin names once the API documents them.
const leagueName = (key: string) => key.toLowerCase().replace(/^.*league_/, "");
const pick = (row: Data, pattern: RegExp) => Object.keys(row).find(key => pattern.test(key));
const number = (value: unknown) => typeof value === "number" ? value.toLocaleString() : text(value) || "—";

function Rules({ data, t }: { data: Data; t: Localize }) {
  const flat: Data = { ...data, ...record(data.versions), ...record(data.catalog) };
  const versions = Object.entries(flat).filter(([key, value]) => /version$/i.test(key) && (typeof value === "number" || typeof value === "string"));
  const hashes = Object.entries(flat).filter(([key]) => /sha|hash/i.test(key));
  const leagues = Object.values(data).flatMap(value => Array.isArray(value) && records(value).some(row => pick(row, /min.*(rp|rating|points)|^min$/i)) ? records(value) : []);
  const used = new Set([...versions, ...hashes].map(([key]) => key));
  const rest = Object.fromEntries(Object.entries(data).filter(([key, value]) => !used.has(key) && !(Array.isArray(value) && records(value).every(row => leagues.includes(row)) && leagues.length)));
  return <>
    {versions.length > 0 && <div className="rr-summary">{versions.map(([key, value]) =>
      <div key={key}><span>{t(key)}</span><strong>v{text(value)}</strong></div>)}</div>}
    {leagues.length > 0 && <section className="rr-card"><h3>{t("leagues")}</h3>
      <div className="table-scroll"><table className="rr-wide"><thead><tr>
        {["#", "league", "minRp", "maxRp"].map(key => <th key={key} scope="col">{key === "#" ? key : t(key)}</th>)}</tr></thead>
        <tbody>{leagues.map((row, index) => {
          const raw = text(row[pick(row, /^(key|code|id|league|name)$/i) ?? ""]);
          const name = leagueName(raw);
          return <tr key={raw || index}><td>{index + 1}</td>
            <td><span className={"rr-league rr-league-" + name} aria-hidden="true"/>{t(name)}</td>
            <td>{number(row[pick(row, /min/i) ?? ""])}</td><td>{number(row[pick(row, /max/i) ?? ""] ?? null)}</td></tr>;
        })}</tbody></table></div></section>}
    {hashes.length > 0 && <details className="rr-card"><summary>{t("technical")}</summary><dl className="rr-rows">
      {hashes.map(([key, value]) => <div key={key}><dt>{t(key)}</dt><dd><code className="rr-id">{text(value)}</code>{" "}
        <button type="button" className="rr-copy" aria-label={t("copy")} onClick={() => void navigator.clipboard?.writeText(text(value))}>⧉</button></dd></div>)}
    </dl></details>}
    {Object.keys(rest).length > 0 && <Display value={rest} t={t}/>}
  </>;
}

function Runs({ t, allowed }: { t: Localize; allowed: (op: Operation) => boolean }) {
  const [run, setRun] = useState("");
  if (!run) return <ReadOperation op={operation("/runs")} t={t}>{data =>
    <DataTable items={records(record(data).items)} t={t} onOpen={row => setRun(text(row.id))}/>}</ReadOperation>;
  return <>
    <div className="toolbar"><Button onClick={() => setRun("")}>{t("back")}</Button><span className="rr-id">{run}</span></div>
    <ReadOperation key={run} op={operation("/runs/{id}")} params={{id: run}} t={t}/>
    <div className="rr-commands">{["review", "invalidate"].map(action => operation("/runs/{id}/" + action, "POST")).filter(allowed).map(op =>
      <MutationForm key={op.path} op={op} params={{id: run}} title={t(op.path.endsWith("review") ? "reviewRun" : "invalidateScore")} t={t}/>)}</div>
  </>;
}

export function Ranked({ t, allowed }: { t: Localize; allowed: (op: Operation) => boolean }) {
  const tabs = [
    ["rules", "/ranked"], ["leaderboard", "/leaderboards/global"], ["runs", "/runs"],
    ["rp-corrections", "/players/{id}/rp-corrections", "POST"],
  ].filter(([, path, method]) => allowed(operation(path, (method ?? "GET") as Operation["method"])));
  const [tab, setTab] = useState(tabs[0]?.[0] ?? "");
  if (!tabs.length) return <p>{t("noAccess")}</p>;
  const refresh = operation("/leaderboards/refresh", "POST");
  return <div className="rr-overview">
    <nav className="toolbar rr-tabs" aria-label={t("ranked")}>{tabs.map(([key]) =>
      <Button key={key} aria-pressed={key === tab} onClick={() => setTab(key)}>{t(key === "rules" ? "rankedRules" : key === "runs" ? "matchHistory" : key)}</Button>)}</nav>
    {tab === "rules" && <ReadOperation op={operation("/ranked")} t={t}>{data => <Rules data={record(data)} t={t}/>}</ReadOperation>}
    {tab === "leaderboard" && <>
      {allowed(refresh) && <MutationForm op={refresh} title={t("/leaderboards/refresh")} t={t}/>}
      <ReadOperation op={operation("/leaderboards/global")} t={t}/>
    </>}
    {tab === "runs" && <Runs t={t} allowed={allowed}/>}
    {tab === "rp-corrections" && <MutationForm open op={operation("/players/{id}/rp-corrections", "POST")}
      title={t("rp-corrections")} override={schemas.RpCorrectionDto} t={t}/>}
  </div>;
}
