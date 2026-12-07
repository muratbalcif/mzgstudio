import { useState } from "react";
import { Button } from "@mzg/ui";
import { operations, playerSections, schemas, type Operation } from "@mzg/shared/reflex-rush";
import { record, records, text } from "./client";
import { DataTable, Display, MutationForm, ReadOperation, operation, type Localize } from "./operation";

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
    <DataTable items={records(record(data).items)} t={t}
      columns={directory === "/players" ? ["username", "display_name", "public_code", "league", "status", "id"] : undefined}
      onOpen={row => open(text(row.id))}/>}
  </ReadOperation>;
  if (!selected) return <>
    <div className="toolbar rr-tabs">
      {["/players", "/players/deletion-requests"].filter(path => allowed(operation(path))).map(path =>
        <Button key={path} aria-pressed={directory === path} onClick={() => setDirectory(path)}>{t(path.split("/").at(-1)!)}</Button>)}
    </div>
    {table}
  </>;
  const sections = playerSections.filter(section =>
    (section !== "purchases" || permissions.includes("purchases.read")) &&
    (section !== "moderation" || permissions.includes("moderation.read")));
  return <>
    <div className="toolbar rr-tabs"><Button onClick={() => setSelected("")}>{t("back")}</Button>
      <span className="rr-id">{selected}</span></div>
    <nav className="toolbar rr-tabs" aria-label={t("details")}>
      {["details", ...sections, "ops"].map(section =>
        <Button key={section} aria-pressed={section === tab} onClick={() => setTab(section)}>{t(section)}</Button>)}
    </nav>
    {tab === "details" ? <ReadOperation key={selected} op={operation("/players/{id}")} params={{id: selected}} t={t}/> :
      sections.some(section => section === tab) ? <ReadOperation key={selected + tab} op={operation("/players/{id}/{section}")}
        params={{id: selected, section: tab}} t={t}/> :
      <ReadOperation key={selected} op={operation("/players/{id}")} params={{id: selected}} t={t}>{result =>
        <div className="rr-commands">
          {operations.filter(op => op.method === "POST" && op.path.startsWith("/players/{id}/") && allowed(op)).filter(op => {
            const status = record(result).status;
            if (op.path.endsWith("/deletion-review")) return status === "deleting";
            if (op.path.endsWith("/unsuspend")) return status === "suspended";
            if (op.path.endsWith("/suspend")) return status === "active";
            return true;
          }).sort((left, right) => tab === "deletion-review"
            ? Number(right.path.endsWith("/deletion-review")) - Number(left.path.endsWith("/deletion-review")) : 0).map(op => {
            const fields = schemas[op.body ?? ""];
            const override = op.body === "WalletAdjustDto" && !permissions.includes("economy.correct")
              ? { ...fields, kind: { ...fields.kind, enum: ["GRANT"] }, amount: { ...fields.amount, minimum: 1 } }
              : op.body === "SuspendDto" && !permissions.includes("players.suspend.permanent")
                ? { ...fields, kind: { ...fields.kind, enum: ["TEMPORARY"] } } : undefined;
            return <MutationForm key={op.path} op={op} params={{id: selected}} title={t(op.path.split("/").at(-1)!)} override={override} t={t}/>;
          })}
          <details><summary>{t("details")}</summary><Display value={result} t={t}/></details>
        </div>}
      </ReadOperation>}
  </>;
}
