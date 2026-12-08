import { text, type Data } from "./client";

const CELL_LIMIT = 160;
export const EXPORT_LIMIT = 500;
const formula = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/;

function cell(value: unknown) {
  const raw = text(value).slice(0, CELL_LIMIT);
  const safe = typeof value === "string" && formula.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function aggregateCsv(rows: Data[], columns: string[]) {
  return [columns.map(cell).join(","), ...rows.slice(0, EXPORT_LIMIT).map(row =>
    columns.map(column => cell(row[column])).join(","))].join("\r\n");
}

export function exportAggregate(name: string, rows: Data[], columns: string[]) {
  const url = URL.createObjectURL(new Blob([aggregateCsv(rows, columns)], {type:"text/csv;charset=utf-8"}));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "reflex-rush-" + name + ".csv";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
