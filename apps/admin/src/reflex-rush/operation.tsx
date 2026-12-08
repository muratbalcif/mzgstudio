import { isValidElement, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Confirm } from "@mzg/ui";
import { operations, schemas, type Field, type Operation } from "@mzg/shared/reflex-rush";
import { call, record, records, resource, text, type Data } from "./client";
import { labels } from "./labels";

export type Localize = (key: string) => string;
export function errorText(error: Error, t: Localize) {
  const code = error.message.split(" · ")[0];
  const label = t(code);
  return (label === code.replaceAll("_", " ") ? t("error") : label) + " · " + error.message;
}
// shortcut: Europe/Istanbul has been fixed UTC+3 since 2016; switch to a tz library if Turkey restores DST.
const istanbulFormatter = new Intl.DateTimeFormat("sv-SE", {timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "medium"});
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const dateTimeField = (name: string) => name.endsWith("_at");
/** UTC instant -> "YYYY-MM-DDTHH:mm:ss" Istanbul wall time, for datetime-local inputs. */
export function istanbulInput(value: unknown) {
  const date = typeof value === "number" ? new Date(value) : new Date(text(value));
  return Number.isFinite(date.valueOf()) ? istanbulFormatter.format(date).replace(" ", "T") : "";
}
/** Istanbul wall time from a datetime-local input -> UTC ISO instant for the API. */
export function istanbulUtc(input: string) {
  const local = input.length === 16 ? input + ":00" : input;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(local)) throw new Error("invalid");
  const date = new Date(local + "+03:00");
  if (istanbulInput(date.toISOString()) !== local) throw new Error("invalid");
  return date.toISOString();
}
export function istanbulText(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" })
    .format(new Date(value)) + " TRT";
}
export function countdown(target: string, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((Date.parse(target) - now) / 60_000));
  return `${Math.floor(minutes / 1440)}d ${Math.floor(minutes / 60) % 24}h ${minutes % 60}m`;
}
export const operation = (path: string, method: Operation["method"] = "GET") =>
  operations.find(item => item.path === path && item.method === method)!;

export function Fields({ fields, defaults = {}, t }: { fields: Record<string, Field>; defaults?: Data; t: Localize }) {
  return <>{Object.entries(fields).map(([name, field]) => {
    const value = defaults[name];
    const structured = field.type === "object" || field.type === "array" || !!field.$ref;
    const integer = field.type === "integer" || field.type === "number";
    const required = field.required;
    return <label key={name}>{t(name)}
      {field.enum || field.type === "boolean" ?
        <select name={name} aria-label={t(name)} required={required} defaultValue={typeof value === "boolean" ? String(value) : text(value)}>
          <option value="">—</option>{(field.enum ?? ["true", "false"]).map(option => <option key={option} value={option}>{t(option)}</option>)}
        </select> : structured || ["reason", "note", "body", "body_en", "body_tr"].includes(name) ?
        <textarea name={name} required={required} minLength={field.minLength} maxLength={field.maxLength}
          rows={structured ? 5 : 3} defaultValue={structured && value !== undefined ? JSON.stringify(value, null, 2) : text(value)} /> :
        dateTimeField(name) ? <input name={name} type="datetime-local" step="1" required={required} defaultValue={istanbulInput(value)}
          aria-describedby="rr-tz-note"/> :
        <input name={name} required={required} minLength={field.minLength} maxLength={field.maxLength} defaultValue={text(value)}
          type={integer ? "number" : "text"} min={field.minimum} max={field.maximum} step={field.type === "number" ? "any" : undefined}
          placeholder={name.endsWith("_at") || field.pattern?.includes("\\d{4}") ? "YYYY-MM-DD / ISO 8601" : undefined} />}
    </label>;
  })}{Object.keys(fields).some(dateTimeField) && <small id="rr-tz-note" className="rr-note">{t("istanbulTime")}</small>}</>;
}

export function fieldValues(form: FormData, fields: Record<string, Field>) {
  return Object.fromEntries(Object.entries(fields).flatMap(([name, field]) => {
    const raw = String(form.get(name) ?? "").trim();
    const value = raw && dateTimeField(name) && !ISO_INSTANT.test(raw) ? istanbulUtc(raw) : raw;
    if (!value) {
      if (field.required) throw new Error(name);
      return [];
    }
    if (field.pattern && !new RegExp(field.pattern).test(value)) throw new Error(name);
    if (field.type === "integer" || field.type === "number") return [[name, Number(value)]];
    if (field.type === "boolean") return [[name, value === "true"]];
    if (field.$ref || field.type === "object" || field.type === "array") {
      const parsed: unknown = JSON.parse(value);
      if (field.type === "array" ? !Array.isArray(parsed) : !parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(name);
      return [[name, parsed]];
    }
    return [[name, value]];
  }));
}

export function Display({ value, t }: { value: unknown; t: Localize }): ReactNode {
  if (value === null || value === undefined) return <span>—</span>;
  if (Array.isArray(value)) {
    if (!value.length) return <p className="empty">{t("noResults")}</p>;
    if (value.every(item => item && typeof item === "object" && !Array.isArray(item))) {
      return <DataTable items={records(value)} t={t}/>;
    }
    return <ul>{value.map((item, index) => <li key={index}><Display value={item} t={t}/></li>)}</ul>;
  }
  if (typeof value === "string" && ISO_INSTANT.test(value)) return <time dateTime={value} title={value}>{istanbulText(value)}</time>;
  if (typeof value !== "object") return <span>{typeof value === "boolean" ? t(String(value)) : text(value)}</span>;
  const obj = record(value);
  if (["measured", "estimated", "unavailable"].includes(text(obj.status)) && Object.hasOwn(obj, "value")) {
    return <div>
      <span className="rr-metric-state">{t(text(obj.status))}</span>
      {obj.status !== "unavailable" && <Display value={obj.value} t={t}/>}
      {typeof obj.note === "string" && <small className="rr-note">{obj.note}</small>}
    </div>;
  }
  if (!Object.keys(obj).length) return <span>—</span>;
  return <dl className="rr-data">{Object.entries(obj).map(([key, item]) =>
    <div key={key}><dt>{t(key)}</dt><dd><Display value={item} t={t}/></dd></div>)}</dl>;
}

export function DataTable({ items, columns, onOpen, t }: {
  items: Data[]; columns?: string[]; onOpen?: (item: Data) => void; t: Localize;
}) {
  const keys = columns ?? [...new Set(items.flatMap(item => Object.keys(item)))];
  if (!items.length) return <p className="empty">{t("noResults")}</p>;
  return <div className="table-scroll"><table><thead><tr>
    {keys.map(key => <th key={key} scope="col">{t(key)}</th>)}
    {onOpen && <th scope="col">{t("details")}</th>}
  </tr></thead><tbody>{items.map((item, index) => <tr key={index}>
    {keys.map(key => <td key={key}>{isValidElement(item[key]) ? item[key] : item[key] && typeof item[key] === "object"
      ? <details><summary>{t("details")}</summary><Display value={item[key]} t={t}/></details>
      : <Display value={item[key]} t={t}/>}</td>)}
    {onOpen && <td><Button onClick={() => onOpen(item)}>{t("open")}</Button></td>}
  </tr>)}</tbody></table></div>;
}

export function ReadOperation({ op, t, params = {}, fixedQuery = {}, auto = true, children }: {
  op: Operation; t: Localize; params?: Record<string, string>; fixedQuery?: Record<string,string>; auto?: boolean; children?: (data: unknown) => ReactNode;
}) {
  const pathFields: Record<string, Field> = Object.fromEntries(
    Array.from(op.path.matchAll(/\{(\w+)\}/g), ([, key]) => key).filter(key => !params[key])
      .map(key => [key, key === "domain" ? { enum: ["minigames", "ads", "flags"], required: true } : { required: true }]),
  );
  const { cursor, offset, ...candidateFilters } = op.query;
  const filters = Object.fromEntries(Object.entries(candidateFilters).filter(([key])=>!Object.hasOwn(fixedQuery,key)));
  const canPage = !!cursor || !!offset;
  const [path, setPath] = useState(() => auto && !Object.keys(pathFields).length &&
    !Object.values(filters).some(field => field.required) ? resource(op.path, params) : "");
  const [page, setPage] = useState(0);
  const [cursors, setCursors] = useState<string[]>([]);
  const query = new URL(path || "/", "https://reflex.invalid");
  for (const [key,value] of Object.entries(fixedQuery)) query.searchParams.set(key,value);
  if (canPage && !query.searchParams.has("limit")) query.searchParams.set("limit", "25");
  const take = Number(query.searchParams.get("limit") ?? 25);
  if (cursor && page > 0) query.searchParams.set("cursor", cursors[page - 1]);
  if (offset && page > 0) query.searchParams.set("offset", String(page * take));
  const target = query.pathname + query.search;
  const result = useQuery({ queryKey: ["rr", target], queryFn: () => call(target), enabled: !!path });
  const data = record(result.data);
  const next = text(data.next_cursor);
  const canNext = !!next || (!!offset && page * take + take <= 10000 && records(data.items).length === take);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const filters = Object.fromEntries([...form.entries()].filter(([key, value]) => !Object.hasOwn(pathFields, key) && String(value).trim())
      .map(([key, value]) => [key, String(value).trim()]));
    const route = resource(op.path, { ...Object.fromEntries([...form.entries()].map(([key, value]) => [key, String(value).trim()])), ...params });
    const search = new URLSearchParams(filters).toString();
    setPage(0);
    setCursors([]);
    const updated = route + (search ? "?" + search : "");
    if (updated === path && page === 0) void result.refetch();
    setPath(updated);
  }

  return <>
    {(Object.keys(filters).length > 0 || Object.keys(pathFields).length > 0 || !auto) &&
      <form className="rr-form" onSubmit={submit}>
        <div className="form-grid">
          <Fields fields={pathFields} t={t}/>
          {op.path === "/players" ? <>
            <label className="rr-search">{t("search")}<input name="q" placeholder={t("searchHint")} minLength={2} maxLength={120}/></label>
            <details className="rr-filters"><summary>{t("filters")}</summary><div className="form-grid">
              <Fields fields={Object.fromEntries(Object.entries(filters).filter(([name]) => name !== "q"))} defaults={{limit: 25}} t={t}/>
            </div></details>
          </> : <Fields fields={filters} defaults={canPage ? {limit: 25} : {}} t={t}/>}
        </div>
        <div className="toolbar"><Button type="submit" className="primary">{t(op.path === "/players" ? "search" : "load")}</Button></div>
      </form>}
    {path && result.isPending && <p role="status">{t("loading")}</p>}
    {result.error && <p role="alert">{errorText(result.error, t)} <Button onClick={() => void result.refetch()}>{t("retry")}</Button></p>}
    {result.data !== undefined && (children ? children(result.data) : <Display value={result.data} t={t}/>)}
    {result.data !== undefined && canPage && <div className="toolbar">
      <Button disabled={page === 0} onClick={() => setPage(page - 1)}>{t("previous")}</Button>
      <span>{page + 1}</span>
      <Button disabled={!canNext} onClick={() => {
        if (next) setCursors([...cursors.slice(0, page), next]);
        setPage(page + 1);
      }}>{t("next")}</Button>
    </div>}
  </>;
}

export function MutationForm({ op, title, t, open, params = {}, defaults, override, expected, extraFields, domains, onSuccess, beforeConfirm }: {
  op: Operation; title: string; t: Localize; open?: boolean; params?: Record<string, string>; defaults?: Data;
  override?: Record<string, Field>; expected?: string; domains?: string[];
  extraFields?: { render: ReactNode; parse: (form: FormData) => Data };
  onSuccess?: (data: unknown) => void; beforeConfirm?: () => boolean;
}) {
  const query = useQueryClient();
  const [error, setError] = useState("");
  const [prepared, setPrepared] = useState<{ path: string; body: string; key: string }>();
  const attempts = useRef(new Map<string, string>());
  const mutation = useMutation({
    mutationFn: (command: NonNullable<typeof prepared>) => call(command.path, { ...command, method: op.method }),
    onSuccess: (data, command) => {
      attempts.current.delete(command.path + "\n" + command.body);
      setPrepared(undefined);
      void query.invalidateQueries({queryKey: ["rr"]});
      onSuccess?.(data);
    },
  });
  const bodyFields = override ?? schemas[op.body ?? ""] ?? {};
  const pathFields: Record<string, Field> = Object.fromEntries(
    Array.from(op.path.matchAll(/\{(\w+)\}/g), ([, key]) => key).filter(key => !params[key])
      .map(key => [key, key === "domain" ? { enum: domains ?? ["minigames", "ads", "flags"], required: true } : { required: true }]),
  );

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const values = fieldValues(form, bodyFields);
      if (expected && values.confirm !== expected) throw new Error("CONFIRMATION_REQUIRED");
      const body = JSON.stringify({ ...values, ...extraFields?.parse(form) });
      const path = resource(op.path, { ...Object.fromEntries([...form.entries()].map(([key, value]) => [key, String(value).trim()])), ...params });
      const fingerprint = path + "\n" + body;
      const key = attempts.current.get(fingerprint) ?? crypto.randomUUID();
      setPrepared({path, body, key});
      setError("");
      mutation.reset();
    } catch (error) {
      const key = error instanceof Error ? error.message : "";
      const custom = key === "previewExpired" || key.startsWith("invalid") || /^[A-Z_]+$/.test(key);
      setError(t(custom && Object.hasOwn(labels,key) ? key : "invalid"));
    }
  }

  return <details className="rr-command" open={open}><summary>{title}</summary>
    <form className="rr-form" onSubmit={prepare} onChange={() => setPrepared(undefined)}>
      <fieldset disabled={mutation.isPending}>
        <div className="form-grid">
          <Fields fields={pathFields} t={t}/>
          <Fields fields={bodyFields} defaults={defaults} t={t}/>
        </div>
        {extraFields?.render}
        {expected && <p>{t("confirm")} <code>{expected}</code></p>}
        <Button type="submit">{t("submit")}</Button>
      </fieldset>
    </form>
    {error && <p role="alert">{error}</p>}
    {prepared && <Confirm trigger={<Button className="primary" disabled={mutation.isPending}>{t("confirmAction")}</Button>}
      title={title} description={t("confirmDescription") + " " + prepared.path}
      cancel={t("cancel")} confirm={t("confirmAction")} onConfirm={() => {
        if (beforeConfirm && !beforeConfirm()) {
          setPrepared(undefined);
          setError(t("previewExpired"));
          return;
        }
        attempts.current.set(prepared.path + "\n" + prepared.body, prepared.key);
        mutation.mutate(prepared);
      }}/>}
    {mutation.isError && <p role="alert">{errorText(mutation.error, t)}</p>}
    {mutation.isSuccess && <p role="status">{t("success")}</p>}
  </details>;
}
