import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { AlertTriangle, BadgeCheck, Clock, Coins, ExternalLink, Filter, KeyRound, LayoutDashboard, List, Package, Scale, Search, Undo2 } from "lucide-react";
import { Button } from "@mzg/ui";
import { call, record, records, text, type Data } from "./client";
import { Drawer, Kpi, KpiRow, LoadError, Pager, Skeleton, Status, Tabs } from "./kit";
import { QueryState, canRead, useResource, type ManagementProps } from "./management";
import { DataTable, istanbulInput, type Localize } from "./operation";

const when = (value: unknown) => value ? istanbulInput(value).replace("T", " ") : "—";
const short = (id: unknown) => text(id).slice(0, 8);
// Store transaction ids and receipts are never rendered: they are store credentials-adjacent and grant authority stays in Studio.
const STUDIO = "#purchases";

type Filters = { status: string; platform: string; player_id: string };
const empty: Filters = { status: "", platform: "", player_id: "" };

function usePurchases(filters: Filters) {
  const search = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  return useInfiniteQuery({
    queryKey: ["rr", "/purchases", search.toString()], initialPageParam: "",
    queryFn: ({ pageParam }) => call("/purchases?limit=100" + (search.size ? "&" + search : "") + (pageParam ? "&cursor=" + encodeURIComponent(pageParam) : "")),
    getNextPageParam: last => text(record(last).next_cursor) || undefined,
  });
}

function StudioLink({ t }: { t: Localize }) {
  return <a className="rr-link" href={STUDIO}><ExternalLink size={14} aria-hidden="true"/> {t("openStudioPurchases")}</a>;
}

function Overview({ rows, more, reconciliation, t }: { rows: Data[]; more: boolean; reconciliation: Data | undefined; t: Localize }) {
  const count = (status: string) => rows.filter(row => row.status === status).length;
  const scope = t(more ? "latestRows" : "allRows").replace("{n}", String(rows.length));
  return <>
    <KpiRow>
      <Kpi icon={Coins} label="availableRevenue" value={null} note="revenueInStudio" t={t}/>
      <Kpi icon={BadgeCheck} label="successfulPurchases" value={count("GRANTED")} note={scope} t={t}/>
      <Kpi icon={Clock} label="pendingTransactions" value={count("PENDING")} note={scope} t={t}/>
      <Kpi icon={AlertTriangle} label="failedGrants" value={reconciliation ? records(reconciliation.stuck_purchases).length : null} note={reconciliation ? "stuckOver15m" : undefined} t={t}/>
      <Kpi icon={Undo2} label="refunds" value={count("REVOKED")} note={scope} t={t}/>
    </KpiRow>
    <p className="rr-note">{t("purchaseAuthority")} <StudioLink t={t}/></p>
  </>;
}

function Detail({ id, t, onClose }: { id: string; t: Localize; onClose: () => void }) {
  const detail = useResource(`/purchases/${id}`, true);
  const data = record(detail.data);
  const purchase = record(data.purchase);
  return <Drawer title={t("transactionDetails")} onClose={onClose} t={t}>
    <QueryState query={detail} t={t} title="purchaseUnavailable"/>
    {detail.data !== undefined && <>
      <dl className="rr-pairs">{([["product", text(purchase.productId)], ["platform", t(text(purchase.platform))], ["status", t(text(purchase.status))],
        ["environment", t(text(purchase.environment))], ["purchaseDate", when(purchase.createdAt)], ["verifiedAt", when(purchase.verifiedAt)],
        ["refundedAt", when(purchase.revokedAt)], ["playerId", text(purchase.playerId)]] as const).map(([key, value]) =>
        <div key={key}><dt>{t(key)}</dt><dd>{value || "—"}</dd></div>)}</dl>
      <h4>{t("verificationHistory")}</h4>
      <DataTable t={t} columns={["createdAt", "status", "errorCode"]} items={records(data.verifications).map(row =>
        ({ createdAt: when(row.createdAt), status: <Status value={text(row.status)} t={t}/>, errorCode: text(row.errorCode) || "—" }))}/>
      <h4>{t("grantHistory")}</h4>
      <DataTable t={t} columns={["entitlementId", "grantedAt", "revokedAt"]} items={records(data.entitlements).map(row =>
        ({ entitlementId: text(row.entitlementId), grantedAt: when(row.grantedAt), revokedAt: when(row.revokedAt) }))}/>
      <DataTable t={t} columns={["createdAt", "type", "amount", "status"]} items={records(data.wallet_ledger).map(row =>
        ({ createdAt: when(row.createdAt), type: t(text(row.transactionType)), amount: `${text(row.amount)} SC`, status: t(text(row.synchronizationStatus)) }))}/>
      <h4>{t("refundHistory")}</h4>
      <p>{purchase.revokedAt ? t("refundedOn").replace("{date}", when(purchase.revokedAt)) : t("noRefund")}</p>
      <h4>{t("reconciliationHistory")}</h4>
      <p className="rr-note">{t("grantRetryInStudio")} <StudioLink t={t}/></p>
    </>}
  </Drawer>;
}

function Transactions({ query, filters, setFilters, t }: {
  query: ReturnType<typeof usePurchases>; filters: Filters; setFilters: (next: Filters) => void; t: Localize;
}) {
  const [drawer, setDrawer] = useState(false);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [open, setOpen] = useState("");
  const all = query.data?.pages.flatMap(item => records(record(item).items)) ?? [];
  const needle = q.trim().toLowerCase();
  const rows = needle ? all.filter(row => [row.playerId, row.productId, row.platform, row.status].some(value => text(value).toLowerCase().includes(needle))) : all;
  const active = Object.values(filters).filter(Boolean).length;
  const goTo = (next: number) => { if ((next + 1) * size > rows.length && query.hasNextPage) void query.fetchNextPage(); setPage(next); };
  return <>
    <div className="rr-filter-row">
      <label className="rr-search"><Search size={16} aria-hidden="true"/>
        <input type="search" placeholder={t("searchPurchases")} aria-label={t("searchPurchases")} value={q} onChange={event => { setQ(event.target.value); setPage(0); }}/></label>
      <Button onClick={() => setDrawer(true)}><Filter size={16} aria-hidden="true"/> {t("filters")}{active ? ` (${active})` : ""}</Button>
    </div>
    {query.error ? <LoadError error={query.error} title="purchasesUnavailable" onRetry={() => void query.refetch()} t={t}/> :
      query.isPending ? <Skeleton rows={5}/> : <section className="rr-card">
        <DataTable t={t} columns={["player", "product", "platform", "amount", "status", "purchaseDate"]} onOpen={row => setOpen(text(row.id))}
          items={rows.slice(page * size, (page + 1) * size).map(row => ({ id: row.id, player: short(row.playerId), product: text(row.productId),
            platform: t(text(row.platform)), amount: <span title={t("amountInStudio")}>{t("unavailable")}</span>,
            status: <Status value={text(row.status)} t={t}/>, purchaseDate: when(row.createdAt) }))}/>
        <Pager page={page} size={size} total={rows.length} more={query.hasNextPage} onPage={goTo} onSize={value => { setSize(value); setPage(0); }} t={t}/>
      </section>}
    {drawer && <Drawer title={t("filters")} onClose={() => setDrawer(false)} t={t}>
      <form className="form-grid" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setFilters({ status: text(form.get("status")), platform: text(form.get("platform")), player_id: text(form.get("player_id")).trim() });
        setPage(0); setDrawer(false);
      }}>
        <label>{t("status")}<select name="status" defaultValue={filters.status}><option value="">{t("all")}</option>
          {["PENDING", "GRANTED", "REVOKED"].map(value => <option key={value} value={value}>{t(value)}</option>)}</select></label>
        <label>{t("platform")}<select name="platform" defaultValue={filters.platform}><option value="">{t("all")}</option>
          {["android", "ios"].map(value => <option key={value} value={value}>{t(value)}</option>)}</select></label>
        <label>{t("playerId")}<input name="player_id" defaultValue={filters.player_id} pattern="[0-9a-fA-F-]{36}"/></label>
        <div className="toolbar"><Button type="submit" className="primary">{t("apply")}</Button>
          <Button type="button" onClick={() => { setFilters(empty); setPage(0); setDrawer(false); }}>{t("clear")}</Button></div>
      </form>
    </Drawer>}
    {open && <Detail id={open} t={t} onClose={() => setOpen("")}/>}
  </>;
}

function Products({ rows, t }: { rows: Data[]; t: Localize }) {
  const products = Object.values(rows.reduce<Record<string, Data>>((result, row) => {
    const key = text(row.productId) + "|" + text(row.platform);
    const item = result[key] ??= { product: text(row.productId), platform: t(text(row.platform)), purchases: 0, granted: 0, refunded: 0 };
    item.purchases = Number(item.purchases) + 1;
    if (row.status === "GRANTED") item.granted = Number(item.granted) + 1;
    if (row.status === "REVOKED") item.refunded = Number(item.refunded) + 1;
    return result;
  }, {}));
  return <section className="rr-card">
    <p className="rr-note">{t("productsFromPurchases")} <StudioLink t={t}/></p>
    <DataTable t={t} columns={["product", "platform", "purchases", "granted", "refunded"]} items={products}/>
  </section>;
}

function Reconciliation({ query, t }: { query: ReturnType<typeof useResource>; t: Localize }) {
  if (query.error || query.isPending) return <QueryState query={query} t={t} title="reconciliationUnavailable"/>;
  const data = record(query.data);
  const stuck = records(data.stuck_purchases);
  const notifications = records(data.unprocessed_store_notifications);
  const failures = records(data.failed_verifications_24h);
  return <>
    <KpiRow>
      <Kpi icon={Clock} label="stuckPurchases" value={stuck.length} note="stuckOver15m" t={t}/>
      <Kpi icon={AlertTriangle} label="unprocessedNotifications" value={notifications.length} t={t}/>
      <Kpi icon={KeyRound} label="failedVerifications24h" value={failures.reduce((n, row) => n + Number(record(row._count)._all ?? 0), 0)} t={t}/>
    </KpiRow>
    <p className="rr-note">{t("grantRetryInStudio")} <StudioLink t={t}/></p>
    <section className="rr-card"><h3>{t("stuckPurchases")}</h3>
      <DataTable t={t} columns={["player", "product", "platform", "status", "purchaseDate"]} items={stuck.map(row =>
        ({ player: short(row.playerId), product: text(row.productId), platform: t(text(row.platform)), status: <Status value={text(row.status)} t={t}/>, purchaseDate: when(row.createdAt) }))}/></section>
    <div className="rr-split">
      <section className="rr-card"><h3>{t("unprocessedNotifications")}</h3>
        <DataTable t={t} columns={["platform", "notificationType", "status", "createdAt"]} items={notifications.map(row =>
          ({ platform: t(text(row.platform)), notificationType: text(row.notificationType), status: t(text(row.status)), createdAt: when(row.createdAt) }))}/></section>
      <section className="rr-card"><h3>{t("failedVerifications24h")}</h3>
        <DataTable t={t} columns={["status", "errorCode", "count"]} items={failures.map(row =>
          ({ status: t(text(row.status)), errorCode: text(row.errorCode) || "—", count: record(row._count)._all }))}/></section>
    </div>
  </>;
}

export function Purchases(props: ManagementProps) {
  const { t, permissions } = props;
  const readable = canRead(props, "/purchases") && permissions.includes("purchases.read");
  const reconcilable = readable && canRead(props, "/purchases/reconciliation");
  const [filters, setFilters] = useState<Filters>(empty);
  const [tab, setTab] = useState("overview");
  const list = usePurchases(filters);
  const reconciliation = useResource("/purchases/reconciliation", reconcilable);
  if (!readable) return <p>{t("noAccess")}</p>;
  const rows = list.data?.pages.flatMap(item => records(record(item).items)) ?? [];
  const tabs: [string, typeof List][] = [["overview", LayoutDashboard], ["transactions", List], ["products", Package], ["entitlements", BadgeCheck],
    ...(reconcilable ? [["reconciliation", Scale] as [string, typeof List]] : [])];
  return <div className="rr-overview">
    <Tabs label="purchases" tabs={tabs} value={tab} onChange={setTab} t={t}/>
    {tab !== "transactions" && tab !== "reconciliation" && (list.error || list.isPending) &&
      (list.error ? <LoadError error={list.error} title="purchasesUnavailable" onRetry={() => void list.refetch()} t={t}/> : <Skeleton/>)}
    {tab === "overview" && list.data && <Overview rows={rows} more={!!list.hasNextPage} reconciliation={reconcilable && reconciliation.data !== undefined ? record(reconciliation.data) : undefined} t={t}/>}
    {tab === "transactions" && <Transactions query={list} filters={filters} setFilters={setFilters} t={t}/>}
    {tab === "products" && list.data && <Products rows={rows} t={t}/>}
    {tab === "entitlements" && <section className="rr-card"><p className="rr-note">{t("entitlementsFromDetail")}</p></section>}
    {tab === "reconciliation" && <Reconciliation query={reconciliation} t={t}/>}
  </div>;
}
