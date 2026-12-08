import type { ReactNode } from "react";
import { RotateCw, X, type LucideIcon } from "lucide-react";
import { Button } from "@mzg/ui";
import type { Localize } from "./operation";

/** A compact KPI card. `null`/`undefined` means the backend cannot measure it; 0 is a measured zero. */
export function Kpi({ icon: Icon, label, value, note, t }: { icon: LucideIcon; label: string; value: unknown; note?: string; t: Localize }) {
  const available = typeof value === "number" || typeof value === "string" && value !== "";
  return <div className="rr-kpi">
    <span className="rr-kpi-icon" aria-hidden="true"><Icon size={20}/></span>
    <div><small>{t(label)}</small>
      <strong>{available ? (typeof value === "number" ? value.toLocaleString() : value) : t("unavailable")}</strong>
      {(note || !available) && <span className="rr-kpi-note">{note ? t(note) : t("notMeasured")}</span>}</div>
  </div>;
}

export function KpiRow({ children }: { children: ReactNode }) {
  return <div className="rr-kpis">{children}</div>;
}

export function Tabs({ tabs, value, onChange, label, t }: {
  tabs: [string, LucideIcon][]; value: string; onChange: (key: string) => void; label: string; t: Localize;
}) {
  return <nav className="toolbar rr-tabs" aria-label={t(label)}>{tabs.map(([key, Icon]) =>
    <Button key={key} aria-pressed={key === value} onClick={() => onChange(key)}><Icon size={16} aria-hidden="true"/> {t(key)}</Button>)}</nav>;
}

/** Load failure with the API code and request id, and a retry. */
export function LoadError({ error, title, onRetry, t }: { error: Error; title: string; onRetry: () => void; t: Localize }) {
  const [code, requestId] = error.message.split(" · ");
  return <div className="rr-load-error" role="alert">
    <div><strong>{t(title)}</strong><p>{t(code) === code.replaceAll("_", " ") ? t("error") : t(code)}</p>
      <code>{code}{requestId ? " · " + requestId : ""}</code></div>
    <Button onClick={onRetry}><RotateCw size={14} aria-hidden="true"/> {t("retry")}</Button>
  </div>;
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return <div className="rr-skeletons" aria-hidden="true">{Array.from({ length: rows }, (_, index) => <div key={index} className="rr-skeleton"/>)}</div>;
}

export function Drawer({ title, onClose, children, t }: { title: string; onClose: () => void; children: ReactNode; t: Localize }) {
  return <div className="rr-drawer" role="dialog" aria-modal="false" aria-label={title} onKeyDown={event => event.key === "Escape" && onClose()}>
    <div className="toolbar"><strong>{title}</strong>
      <Button aria-label={t("close")} onClick={onClose}><X size={16} aria-hidden="true"/></Button></div>
    {children}
  </div>;
}

export function Status({ value, t }: { value: string; t: Localize }) {
  return <span className={"rr-badge rr-status-" + value.toLowerCase()}>{t(value)}</span>;
}

/** Table footer pager for client-side pages over loaded rows. */
export function Pager({ page, size, total, more, onPage, onSize, t }: {
  page: number; size: number; total: number; more?: boolean; onPage: (page: number) => void; onSize: (size: number) => void; t: Localize;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  return <footer className="rr-pager">
    <label>{t("pageSize")}<select value={size} onChange={event => onSize(Number(event.target.value))}>
      {[10, 25, 50, 100].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
    <span>{t("pageOf").replace("{page}", String(page + 1)).replace("{pages}", pages + (more ? "+" : ""))}</span>
    <Button disabled={page === 0} onClick={() => onPage(page - 1)}>{t("previous")}</Button>
    <Button disabled={page + 1 >= pages && !more} onClick={() => onPage(page + 1)}>{t("next")}</Button>
  </footer>;
}
