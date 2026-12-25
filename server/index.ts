import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

import cors from "cors";
import express from "express";

import { applyCollectionChanges, matchesExpectedRecord, type WithId } from "../src/lib/collectionChanges.js";

/**
 * A tiny local data API for Becoming.
 *
 * Every module (habits, reading, learning, nutrition, reflections...)
 * stores its records as a JSON array in data/<collection>.json. The React
 * app reads/writes through these endpoints (see src/lib/store.ts).
 */

const PORT = 4321;
const DATA_DIR = path.resolve(import.meta.dirname, "..", "data");
const COLLECTION_NAME = /^[a-z][a-z0-9_-]*$/;

fs.mkdirSync(DATA_DIR, { recursive: true });

function collectionPath(name: string) {
  return path.join(DATA_DIR, `${name}.json`);
}

function hasId(value: unknown): value is WithId {
  return typeof value === "object" && value !== null && "id" in value && typeof value.id === "string";
}

function readCollection(name: string): WithId[] {
  try {
    const raw = fs.readFileSync(collectionPath(name), "utf-8");
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every(hasId)) throw new Error("Invalid collection data.");
    return parsed;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}

function writeCollection(name: string, items: WithId[]) {
  const target = collectionPath(name);
  const temp = `${target}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(items, null, 2), "utf-8");
    fs.renameSync(temp, target);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.get("/api/collections", (_req, res) => {
  const names = fs.readdirSync(DATA_DIR)
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.slice(0, -".json".length))
    .filter((name) => COLLECTION_NAME.test(name))
    .sort();
  res.json(names);
});

app.get("/api/collections/:name", (req, res) => {
  const { name } = req.params;
  if (!COLLECTION_NAME.test(name)) {
    res.status(400).json({ error: "invalid collection name" });
    return;
  }
  res.json(readCollection(name));
});

app.patch("/api/collections/:name", (req, res) => {
  const { name } = req.params;
  if (!COLLECTION_NAME.test(name)) {
    res.status(400).json({ error: "invalid collection name" });
    return;
  }
  const { upserts, removedIds, expected } = req.body ?? {};
  if (!Array.isArray(upserts) || !upserts.every(hasId) || !Array.isArray(removedIds) || !removedIds.every((id) => typeof id === "string")) {
    res.status(400).json({ error: "invalid collection changes" });
    return;
  }
  if (expected !== undefined && (upserts.length !== 1 || removedIds.length || (expected !== null && (!hasId(expected) || expected.id !== upserts[0].id)))) {
    res.status(400).json({ error: "invalid conditional collection changes" });
    return;
  }
  // Keep the comparison and write in the same synchronous request handler.
  const current = readCollection(name);
  if (expected !== undefined && !matchesExpectedRecord(current, upserts[0].id, expected)) {
    res.status(409).json({ error: "record changed since it was loaded" });
    return;
  }
  const items = applyCollectionChanges(current, { upserts, removedIds });
  writeCollection(name, items);
  res.json(items);
});

app.use(((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Could not access the collection." });
}) satisfies express.ErrorRequestHandler);

app.listen(PORT, () => {
  console.log(`[becoming-api] listening on http://localhost:${PORT} — data dir: ${DATA_DIR}`);
});
