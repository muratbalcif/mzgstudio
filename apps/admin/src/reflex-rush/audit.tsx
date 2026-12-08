import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { FileText, Filter, RotateCw, Search } from "lucide-react";
import { Button } from "@mzg/ui";
import { call, record, records, text, type Data } from "./client";
import { Drawer, LoadError, Pager, Skeleton, Status } from "./kit";
import { canRead, type ManagementProps } from "./management";
import { DataTable, Display, istanbulInput, type Localize } from "./operation";

const when = (value: unknown) => value ? istanbulInput(value).replace("T", " ") : "—";
const groups = ["PLAYER", "SEASON", "CONFIG", "CAMPAIGN", "CHALLENGE", "REPORT", "RUN", "COSMETIC", "BOT", "ACCESS"];
/** Readable action name; unknown codes fall back to the code in words rather than being hidden. */
export const actionLabel = (code: unknown, t: Localize) => {
  const key = "audit_" + text(code);
  const label = t(key);
  return label !== key && label !== key.replaceAll("_", " ") ? label : text(code).toLowerCase().replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
};
const DAY = 86_400_000;

type Filters = { days: string; actor_id: string; target_type: string; target_id: string };
const initial: Filters = { days: "7", actor_id: "", target_type: "", target_id: "" };

export function AuditLogs(props: ManagementProps) {
  const { t } = props;
  const [filters, setFilters] = useState<Filters>(initial);
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [open, setOpen] = useState<Data>();
  const [now] = useState(() => Date.now());
  const readable = canRead(props, "/audit");
  const search = new URLSearchParams(Object.entries({ actor_id: filters.actor_id, target_type: filters.target_type, target_id: filters.target_id,
    from: new Date(now - Number(filters.days) * DAY).toISOString() }).filter(([, value]) => value));
  const pages = useInfiniteQuery({
    queryKey: ["rr", "/audit", search.toString()], initialPageParam: "", enabled: readable,
    queryFn: ({ pageParam }) => call("/audit?limit=100&" + search + (pageParam ? "&cursor=" + encodeURIComponent(pageParam) : "")),
    getNextPageParam: last => text(record(last).next_cursor) || undefined,
  });
  if (!readable) return <p>{t("noAccess")}</p>;
  const needle = q.trim().toLowerCase();
  const rows = (pages.data?.pages.flatMap(item => records(record(item).items)) ?? []).filter(row =>
    (!group || text(row.action).startsWith(group)) &&
    (!needle || [row.actorId, row.action, actionLabel(row.action, t), row.targetType, row.targetId, row.id, row.requestId].some(value => text(value).toLowerCase().includes(needle))));
  const advanced = [filters.actor_id, filters.target_type, filters.target_id].filter(Boolean).length;
  const filtered = !!(advanced || needle || group || filters.days !== "7");
  const clear = () => { setFilters(initial); setQ(""); setGroup(""); setPage(0); };
  const goTo = (next: number) => { if ((next + 1) * size > rows.length && pages.hasNextPage) void pages.fetchNextPage(); setPage(next); };
  return <div className="rr-overview">
    <p className="rr-note">{t("auditReadOnly")}</p>
    <div className="rr-filter-row">
      <label className="rr-search"><Search size={16} aria-hidden="true"/>
        <input type="search" placeholder={t("searchAudit")} aria-label={t("searchAudit")} value={q} onChange={event => { setQ(event.target.value); setPage(0); }}/></label>
      <select aria-label={t("actionType")} value={group} onChange={event => { setGroup(event.target.value); setPage(0); }}>
        <option value="">{t("allActions")}</option>{groups.map(key => <option key={key} value={key}>{t("auditGroup_" + key)}</option>)}</select>
      <select aria-label={t("range")} value={filters.days} onChange={event => { setFilters({ ...filters, days: event.target.value }); setPage(0); }}>
        {["1", "7", "30", "90"].map(value => <option key={value} value={value}>{t("lastDays").replace("{n}", value)}</option>)}</select>
      <Button onClick={() => setDrawer(true)}><Filter size={16} aria-hidden="true"/> {t("filters")}{advanced ? ` (${advanced})` : ""}</Button>
    </div>
    {pages.error ? <LoadError error={pages.error} title="auditUnavailable" onRetry={() => void pages.refetch()} t={t}/> :
      pages.isPending ? <Skeleton rows={6}/> : <section className="rr-card rr-wide">
        {rows.length ? <>
          <DataTable t={t} columns={["time", "admin", "auditAction", "target", "outcome"]} onOpen={row => setOpen(rows.find(item => item.id === row.id))}
            items={rows.slice(page * size, (page + 1) * size).map(row => ({ id: row.id, time: when(row.createdAt),
              admin: <span>{text(row.actorId)} <small className="rr-note">{t(text(row.actorRole))}</small></span>,
              auditAction: actionLabel(row.action, t),
              target: row.targetType ? `${t("target_" + text(row.targetType)) === "target " + text(row.targetType).replaceAll("_", " ") ? text(row.targetType) : t("target_" + text(row.targetType))} · ${text(row.targetId).slice(0, 8)}` : "—",
              outcome: <Status value={text(row.outcome) || "SUCCESS"} t={t}/> }))}/>
          <Pager page={page} size={size} total={rows.length} more={pages.hasNextPage} onPage={goTo} onSize={value => { setSize(value); setPage(0); }} t={t}/>
        </> : <div className="rr-empty"><FileText size={40} aria-hidden="true"/>
          <strong>{t(filtered ? "noRecordsFiltered" : "noAuditRecords")}</strong>
          {filtered && <Button onClick={clear}><RotateCw size={14} aria-hidden="true"/> {t("clearFilters")}</Button>}</div>}
      </section>}
    {drawer && <Drawer title={t("filters")} onClose={() => setDrawer(false)} t={t}>
      <form className="form-grid" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setFilters({ ...filters, actor_id: text(form.get("actor_id")).trim(), target_type: text(form.get("target_type")).trim().toUpperCase(), target_id: text(form.get("target_id")).trim() });
        setPage(0); setDrawer(false);
      }}>
        <label>{t("admin")}<input name="actor_id" defaultValue={filters.actor_id} pattern="[A-Za-z0-9@._:\-]{1,64}"/></label>
        <label>{t("targetType")}<input name="target_type" defaultValue={filters.target_type} pattern="[A-Za-z_]{1,32}"/></label>
        <label>{t("targetId")}<input name="target_id" defaultValue={filters.target_id} maxLength={64}/></label>
        <div className="toolbar"><Button type="submit" className="primary">{t("apply")}</Button>
          <Button type="button" onClick={() => { clear(); setDrawer(false); }}>{t("clear")}</Button></div>
      </form>
    </Drawer>}
    {open && <Drawer title={actionLabel(open.action, t)} onClose={() => setOpen(undefined)} t={t}>
      <dl className="rr-pairs">{([["time", when(open.createdAt)], ["admin", text(open.actorId)], ["role", t(text(open.actorRole))],
        ["auditAction", actionLabel(open.action, t)], ["targetType", text(open.targetType) || "—"], ["targetId", text(open.targetId) || "—"],
        ["outcome", t(text(open.outcome) || "SUCCESS")], ["auditReason", text(open.reason) || "—"]] as const).map(([key, value]) =>
        <div key={key}><dt>{t(key)}</dt><dd>{value}</dd></div>)}</dl>
      <div className="rr-split">
        <section className="rr-card"><h4>{t("previousValue")}</h4>{open.previousState == null ? <p className="rr-note">—</p> : <Display value={open.previousState} t={t}/>}</section>
        <section className="rr-card"><h4>{t("newValue")}</h4>{open.newState == null ? <p className="rr-note">—</p> : <Display value={open.newState} t={t}/>}</section>
      </div>
      <details className="rr-card"><summary>{t("technical")}</summary>
        <dl className="rr-pairs">{([["auditRecordId", text(open.id)], ["actionCode", text(open.action)], ["requestId", text(open.requestId) || "—"]] as const).map(([key, value]) =>
          <div key={key}><dt>{t(key)}</dt><dd><code>{value}</code></dd></div>)}</dl></details>
    </Drawer>}
  </div>;
}
