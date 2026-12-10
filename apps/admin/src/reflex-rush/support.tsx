import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, Filter, Inbox, LifeBuoy, MessageSquare, RotateCw, Search, UserX } from "lucide-react";
import { Button } from "@mzg/ui";
import { schemas, type Field } from "@mzg/shared/reflex-rush";
import { call, record, records, resource, text, type Data } from "./client";
import { Drawer, Kpi, KpiRow, LoadError, Pager, Skeleton, Status } from "./kit";
import { canRead, QueryState, useResource, type ManagementProps } from "./management";
import { DataTable, Display, MutationForm, ReadOperation, istanbulInput, operation, type Localize } from "./operation";

/** OS-45 Support Tickets: dashboard, compact searchable table, collapsible filters, conversation + player drawer. */
const tickets = "/support/tickets";
const ticket = tickets + "/{id}";
const STATUSES = ["OPEN", "IN_PROGRESS", "WAITING_FOR_USER", "RESOLVED", "CLOSED"];
const CATEGORIES = ["TECHNICAL", "PURCHASE", "ACCOUNT", "PLAYER_REPORT", "FEEDBACK", "OTHER"];
const PRIORITIES = ["URGENT", "HIGH", "NORMAL", "LOW"];
const reason: Field = { minLength: 3, maxLength: 500 };
const when = (value: unknown) => value ? istanbulInput(value).replace("T", " ") : "—";
type Filters = { status: string; category: string; priority: string; assignee: string };
const noFilters: Filters = { status: "", category: "", priority: "", assignee: "" };

export function Support(props: ManagementProps) {
  const { t } = props;
  const readable = canRead(props, "/support/summary");
  const summary = useResource("/support/summary", readable);
  if (!readable) return <p>{t("noAccess")}</p>;
  const counts = record(record(summary.data).by_status);
  const value = (key: string) => summary.data === undefined ? null : Number(counts[key] ?? 0);
  return <div className="rr-overview">
    {summary.error ? <LoadError error={summary.error} title="supportUnavailable" onRetry={() => void summary.refetch()} t={t}/> :
      <KpiRow>
        <Kpi icon={Inbox} label="OPEN" value={value("OPEN")} t={t}/>
        <Kpi icon={Clock} label="IN_PROGRESS" value={value("IN_PROGRESS")} t={t}/>
        <Kpi icon={MessageSquare} label="WAITING_FOR_USER" value={value("WAITING_FOR_USER")} t={t}/>
        <Kpi icon={AlertTriangle} label="urgentOpenTickets" value={summary.data === undefined ? null : Number(record(summary.data).urgent_open ?? 0)} t={t}/>
        <Kpi icon={UserX} label="unassignedOpenTickets" value={summary.data === undefined ? null : Number(record(summary.data).unassigned_open ?? 0)} t={t}/>
        <Kpi icon={CheckCircle2} label="RESOLVED" value={value("RESOLVED")} t={t}/>
      </KpiRow>}
    <TicketTable props={props}/>
  </div>;
}

function TicketTable({ props }: { props: ManagementProps }) {
  const { t } = props;
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [q, setQ] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [selected, setSelected] = useState("");
  const search = new URLSearchParams(Object.entries({ ...filters, q: submitted }).filter(([, v]) => v));
  const pages = useInfiniteQuery({
    queryKey: ["rr", tickets, search.toString()], initialPageParam: "",
    queryFn: ({ pageParam }) => call(tickets + "?limit=100" + (search.size ? "&" + search : "") + (pageParam ? "&cursor=" + encodeURIComponent(pageParam) : "")),
    getNextPageParam: last => text(record(last).next_cursor) || undefined,
  });
  const rows = pages.data?.pages.flatMap(item => records(record(item).items)) ?? [];
  const active = Object.values(filters).filter(Boolean).length;
  const clear = () => { setFilters(noFilters); setQ(""); setSubmitted(""); setPage(0); };
  const goTo = (next: number) => { if ((next + 1) * size > rows.length && pages.hasNextPage) void pages.fetchNextPage(); setPage(next); };
  const set = (key: keyof Filters, value: string) => { setFilters({ ...filters, [key]: value }); setPage(0); };
  return <>
    <form className="rr-filter-row" onSubmit={event => { event.preventDefault(); setSubmitted(q.trim()); setPage(0); }}>
      <label className="rr-search"><Search size={16} aria-hidden="true"/>
        <input type="search" placeholder={t("searchTickets")} aria-label={t("searchTickets")} value={q} maxLength={64}
          onChange={event => setQ(event.target.value)}/></label>
      <select aria-label={t("status")} value={filters.status} onChange={event => set("status", event.target.value)}>
        <option value="">{t("allStatuses")}</option>{STATUSES.map(key => <option key={key} value={key}>{t(key)}</option>)}</select>
      <Button type="button" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
        <Filter size={16} aria-hidden="true"/> {t("filters")}{active ? ` (${active})` : ""}</Button>
    </form>
    {showFilters && <div className="rr-filter-row" role="group" aria-label={t("filters")}>
      <select aria-label={t("ticketCategory")} value={filters.category} onChange={event => set("category", event.target.value)}>
        <option value="">{t("allCategories")}</option>{CATEGORIES.map(key => <option key={key} value={key}>{t(key)}</option>)}</select>
      <select aria-label={t("priority")} value={filters.priority} onChange={event => set("priority", event.target.value)}>
        <option value="">{t("allPriorities")}</option>{PRIORITIES.map(key => <option key={key} value={key}>{t(key)}</option>)}</select>
      <select aria-label={t("assignedTo")} value={filters.assignee === "none" ? "none" : filters.assignee ? "custom" : ""}
        onChange={event => set("assignee", event.target.value === "none" ? "none" : "")}>
        <option value="">{t("anyAssignee")}</option><option value="none">{t("unassigned")}</option>
        {filters.assignee && filters.assignee !== "none" && <option value="custom">{filters.assignee}</option>}</select>
      <Button type="button" onClick={clear}><RotateCw size={14} aria-hidden="true"/> {t("clearFilters")}</Button>
    </div>}
    {pages.error ? <LoadError error={pages.error} title="supportUnavailable" onRetry={() => void pages.refetch()} t={t}/> :
      pages.isPending ? <Skeleton rows={5}/> : <section className="rr-card">
        {rows.length ? <DataTable t={t} columns={["subject", "player", "ticketCategory", "priority", "status", "assignedTo", "updatedAt"]}
          onOpen={row => setSelected(text(row.id))}
          items={rows.slice(page * size, (page + 1) * size).map(row => ({
            id: row.id, subject: text(row.subject),
            player: text(row.player_username) || text(row.player_code),
            ticketCategory: t(text(row.category)), priority: <Status value={text(row.priority)} t={t}/>,
            status: <Status value={text(row.status)} t={t}/>, assignedTo: text(row.assignee_id) || t("unassigned"),
            updatedAt: when(row.updated_at),
          }))}/> :
          <div className="rr-empty"><LifeBuoy size={40} aria-hidden="true"/>
            <strong>{t(active || submitted ? "noTicketsFiltered" : "noTicketsYet")}</strong>
            {(active || submitted) && <Button onClick={clear}><RotateCw size={14} aria-hidden="true"/> {t("clearFilters")}</Button>}</div>}
        {rows.length > 0 && <Pager page={page} size={size} total={rows.length} more={pages.hasNextPage} onPage={goTo}
          onSize={value => { setSize(value); setPage(0); }} t={t}/>}
      </section>}
    {selected && <Drawer title={t("ticketDetail")} onClose={() => setSelected("")} t={t}>
      <TicketDetail id={selected} key={selected} props={props}/></Drawer>}
  </>;
}

function TicketDetail({ id, props }: { id: string; props: ManagementProps }) {
  const { t, allowed } = props;
  const detail = useResource(resource(ticket, { id }));
  const [purchase, setPurchase] = useState("");
  const data = record(detail.data);
  const player = record(data.player);
  const status = text(data.status);
  const reply = operation(ticket + "/reply", "POST");
  const note = operation(ticket + "/notes", "POST");
  const move = operation(ticket + "/status", "POST");
  const assign = operation(ticket + "/assign", "POST");
  const prioritize = operation(ticket + "/priority", "POST");
  const transitions: Record<string, string[]> = {
    OPEN: ["IN_PROGRESS", "RESOLVED", "CLOSED"], IN_PROGRESS: ["WAITING_FOR_USER", "RESOLVED", "CLOSED"],
    WAITING_FOR_USER: ["IN_PROGRESS", "RESOLVED", "CLOSED"], RESOLVED: ["OPEN", "CLOSED"], CLOSED: ["OPEN"],
  };
  return <section>
    <QueryState query={detail} t={t} title="supportUnavailable"/>
    {detail.data !== undefined && <>
      <div className="toolbar"><Status value={status} t={t}/><Status value={text(data.priority)} t={t}/>
        <span className="status">{t(text(data.category))}</span></div>
      <h4>{text(data.subject)}</h4>
      <Conversation messages={records(data.messages)} t={t}/>
      <div className="rr-commands">
        {allowed(reply) && status !== "CLOSED" && <MutationForm op={reply} params={{ id }} title={t("replyToPlayer")} t={t} open
          override={{ body: schemas.SupportReplyDto.body, status: schemas.SupportReplyDto.status }} defaults={{ status: "WAITING_FOR_USER" }}/>}
        {allowed(note) && <MutationForm op={note} params={{ id }} title={t("addInternalNote")} t={t}/>}
        {allowed(move) && (transitions[status] ?? []).map(next =>
          <MutationForm key={next} op={move} params={{ id }} title={t(next === "OPEN" ? "reopenTicket" : next === "RESOLVED" ? "resolveTicket" : next === "CLOSED" ? "closeTicket" : "moveTo_" + next)} t={t}
            override={{ reason }} extraFields={{ render: null, parse: () => ({ status: next }) }}/>)}
        {allowed(assign) && <MutationForm op={assign} params={{ id }} title={t("assignTicket")} t={t}
          override={{ assignee_id: { ...schemas.SupportAssignDto.assignee_id, required: true } }} defaults={{ assignee_id: data.assignee_id }}/>}
        {allowed(assign) && Boolean(data.assignee_id) && <MutationForm op={assign} params={{ id }} title={t("clearAssignment")} t={t}
          override={{}} extraFields={{ render: null, parse: () => ({ assignee_id: null }) }}/>}
        {allowed(prioritize) && <MutationForm op={prioritize} params={{ id }} title={t("setTicketPriority")} t={t} defaults={{ priority: data.priority }}/>}
      </div>
      <details open><summary>{t("playerProfile")}</summary>
        <Display value={{ username: player.username, public_code: player.public_code, id: player.id, created_at: player.created_at,
          deleting: player.deleting }} t={t}/>
        {canRead(props, "/players/{id}") && typeof player.id === "string" &&
          <ReadOperation op={operation("/players/{id}")} params={{ id: player.id }} auto={false} t={t}>
            {payload => <Display value={{ status: record(payload).status, ranked: record(payload).ranked, wallet: record(payload).wallet,
              counts: record(payload).counts }} t={t}/>}</ReadOperation>}
      </details>
      {data.diagnostics ? <details><summary>{t("ticketDiagnostics")}</summary><Display value={data.diagnostics} t={t}/></details> :
        <p className="muted">{t("noDiagnosticsShared")}</p>}
      {text(data.category) === "PURCHASE" && <details open><summary>{t("purchaseReconciliation")}</summary>
        <p className="muted">{t("purchaseReconciliationNote")}</p>
        {records(data.purchases).length ? <DataTable t={t} columns={["createdAt", "productId", "platform", "status", "environment"]}
          items={records(data.purchases).map(row => ({ ...row, createdAt: when(row.createdAt), status: <Status value={text(row.status)} t={t}/> }))}
          onOpen={row => setPurchase(text(row.id))}/> : <p className="muted">{t("noPurchasesForPlayer")}</p>}
        {purchase && canRead(props, "/purchases/{id}") && <ReadOperation key={purchase} op={operation("/purchases/{id}")} params={{ id: purchase }} t={t}>
          {payload => <Display value={payload} t={t}/>}</ReadOperation>}
      </details>}
      <details><summary>{t("statusHistory")}</summary>
        <DataTable t={t} columns={["at", "from", "to", "actor_type", "actor_id", "reason"]}
          items={records(data.status_history).map(row => ({ ...row, at: when(row.at), from: row.from ? t(text(row.from)) : "—", to: t(text(row.to)) }))}/></details>
      <details><summary>{t("auditHistory")}</summary>
        <DataTable t={t} columns={["at", "action", "actor_id", "actor_role", "reason"]}
          items={records(data.audit).map(row => ({ ...row, at: when(row.at) }))}/></details>
    </>}
  </section>;
}

function Conversation({ messages, t }: { messages: Data[]; t: Localize }) {
  if (!messages.length) return <p className="muted">{t("noMessages")}</p>;
  return <ol className="rr-conversation">{messages.map(message => {
    const author = text(message.author);
    return <li key={text(message.id)} className={"rr-msg rr-msg-" + author.toLowerCase()}>
      <small>{t(author === "PLAYER" ? "authorPlayer" : author === "INTERNAL" ? "authorInternal" : "authorSupport")}
        {message.actor_id ? " · " + text(message.actor_id) : ""} · {when(message.created_at)}</small>
      <p>{text(message.body)}</p>
      {records(message.attachments).map(file => <Attachment key={text(file.id)} id={text(file.id)} t={t}/>)}
    </li>;
  })}</ol>;
}

/** Screenshots are fetched on demand through the signed gateway (each view is audited), never via a public URL. */
function Attachment({ id, t }: { id: string; t: Localize }) {
  const [open, setOpen] = useState(false);
  const file = useResource(resource("/support/attachments/{id}", { id }), open);
  const data = record(file.data);
  const mime = text(data.mime);
  return <div className="rr-attachment">
    {!open ? <Button onClick={() => setOpen(true)}>{t("viewScreenshot")}</Button> :
      <><QueryState query={file} t={t}/>
        {(mime === "image/png" || mime === "image/jpeg") && <img alt={t("playerScreenshot")} src={`data:${mime};base64,${text(data.data_base64)}`}/>}</>}
  </div>;
}
