export type ExportRecord = { collection: string; id: string; data: unknown };

export function groupByCollection(records: ExportRecord[]): Record<string, unknown[]> {
  const grouped: Record<string, unknown[]> = {};
  for (const { collection, data } of records) (grouped[collection] ??= []).push(data);
  return grouped;
}

export function toJsonExport(records: ExportRecord[], exportedAt: string): string {
  return JSON.stringify({ app: "Becoming", exportedAt, collections: groupByCollection(records) }, null, 2);
}

/** Quote a CSV cell, and stop spreadsheet apps from running text that looks like a formula. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** One row per record: which collection, its id, its date if it has one, and the full record as JSON. */
export function toCsvExport(records: ExportRecord[]): string {
  const rows = [["collection", "id", "date", "data"]];
  for (const { collection, id, data } of records) {
    const date = typeof data === "object" && data !== null && "date" in data && typeof data.date === "string" ? data.date : "";
    rows.push([collection, id, date, JSON.stringify(data)]);
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
