import assert from "node:assert/strict";
import { test } from "node:test";

import { csvCell, groupByCollection, toCsvExport, toJsonExport, type ExportRecord } from "../src/lib/exportFormat";

const records: ExportRecord[] = [
  { collection: "reflections", id: "2026-12-24", data: { id: "2026-12-24", date: "2026-12-24", mood: "good", learned: "Tries, \"quotes\"\nand lines" } },
  { collection: "books", id: "b1", data: { id: "b1", title: "=SUM(A1)" } },
  { collection: "reflections", id: "2026-12-23", data: { id: "2026-12-23", date: "2026-12-23", mood: null } },
];

test("the JSON export groups every record by collection and keeps it whole", () => {
  const parsed = JSON.parse(toJsonExport(records, "2026-12-24T06:30:00.000Z"));
  assert.equal(parsed.app, "Becoming");
  assert.equal(parsed.exportedAt, "2026-12-24T06:30:00.000Z");
  assert.deepEqual(parsed.collections, groupByCollection(records));
  assert.deepEqual(Object.keys(parsed.collections), ["reflections", "books"]);
  assert.equal(parsed.collections.reflections.length, 2);
  assert.deepEqual(JSON.parse(toJsonExport([], "x")).collections, {});
});

test("CSV cells are quoted when needed and never start like a formula", () => {
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell("line\nbreak"), '"line\nbreak"');
  assert.equal(csvCell("=1+1"), "'=1+1");
  assert.equal(csvCell("-5"), "'-5");
  assert.equal(csvCell("@x,y"), "\"'@x,y\"");
});

test("the CSV export has one row per record, with its date and full JSON", () => {
  const csv = toCsvExport(records);
  const lines = csv.split("\r\n");
  assert.equal(lines[0], "collection,id,date,data");
  assert.equal(lines.at(-1), "");
  assert(lines[1].startsWith("reflections,2026-12-24,2026-12-24,\"{"));
  assert(csv.includes('""learned"":""Tries, \\""quotes\\""\\nand lines""'));
  assert(lines.some((line) => line.startsWith("books,b1,,")));
  assert.equal(toCsvExport([]), "collection,id,date,data\r\n");
});
