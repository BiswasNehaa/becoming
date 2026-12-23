import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createServer } from "vite";

test("the hosted records API rejects stale single-record writes and allows a fresh retry", async (t) => {
  const endpoint = process.env.TEST_SUPABASE_URL;
  const token = process.env.TEST_SUPABASE_ACCESS_TOKEN;
  assert(endpoint && token, "Provide TEST_SUPABASE_URL and TEST_SUPABASE_ACCESS_TOKEN for an isolated local test account.");
  const url = new URL(endpoint);
  assert(url.protocol === "http:" && url.hostname === "127.0.0.1", "The hosted integration test only accepts a local loopback endpoint.");
  const { sub: owner } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()) as { sub?: string };
  assert(owner, "Provide an authenticated local test account token.");
  process.env.VITE_SUPABASE_URL = url.href;
  process.env.VITE_SUPABASE_ANON_KEY = process.env.TEST_SUPABASE_ANON_KEY ?? token;

  const vite = await createServer({ envDir: false, server: { middlewareMode: true, hmr: false } });
  const collection = `qa_running_plan_${randomUUID()}`;
  let client: typeof import("../../src/lib/supabaseClient").supabase = null;
  t.after(async () => {
    try {
      const result = await client?.from("records").delete().eq("user_id", owner).eq("collection", collection);
      assert.ifError(result?.error);
    } finally {
      await vite.close();
    }
  });

  const { supabase } = await vite.ssrLoadModule("/src/lib/supabaseClient.ts") as typeof import("../../src/lib/supabaseClient");
  assert(supabase);
  client = supabase;
  // Authenticate the SDK with the test account token; the database still enforces its policies.
  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: token, refresh_token: "", expires_in: 3600, token_type: "bearer",
        user: { id: owner, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "" },
      },
    },
    error: null,
  });
  const { loadCollection, writeCollection } = await vite.ssrLoadModule("/src/lib/store.ts") as typeof import("../../src/lib/store");
  const initial = { id: "default", startDate: "2026-12-24", repeatedWeeks: [] as number[] };
  const empty = await loadCollection<typeof initial>(collection);
  assert.deepEqual(empty.items, []);
  const writes = await Promise.allSettled([
    writeCollection(empty, [initial], initial.id),
    writeCollection(empty, [initial], initial.id),
  ]);
  assert.equal(writes.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = writes.find((result) => result.status === "rejected");
  assert.match(String(rejected?.reason), /changed in another tab/);

  const before = await loadCollection<typeof initial>(collection);
  const moved = { ...initial, startDate: "2026-12-23" };
  await writeCollection(before, [moved], initial.id);
  await assert.rejects(
    writeCollection(before, [{ ...initial, repeatedWeeks: [1] }], initial.id),
    /changed in another tab/,
  );
  const fresh = await loadCollection<typeof initial>(collection);
  assert.deepEqual(fresh.items, [moved]);
  const repeated = { ...moved, repeatedWeeks: [1] };
  await writeCollection(fresh, [repeated], initial.id);
  assert.deepEqual((await loadCollection<typeof initial>(collection)).items, [repeated]);

  const { sleepBlocks, replaceSleepSession, sleepSessions } = await vite.ssrLoadModule("/src/lib/sleep.ts") as typeof import("../../src/lib/sleep");
  const old = sleepBlocks("night", "2026-12-24", 1410, 390, "");
  const replacement = sleepBlocks("night", "2026-12-24", 180, 600, "");
  assert(old.blocks && replacement.blocks);
  const original = await loadCollection<import("../../src/lib/types").TimeEntry>(collection);
  await writeCollection(original, [...original.items, ...old.blocks]);
  const beforeEdit = await loadCollection<import("../../src/lib/types").TimeEntry>(collection);
  const fetch = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (input, init) => {
    const method = init?.method ?? "GET";
    if (new URL(String(input)).origin === url.origin) {
      requests.push(method);
      if (method === "POST") return new Response(JSON.stringify({ message: "replacement unavailable", code: "TEST" }), { status: 503 });
    }
    return fetch(input, init);
  };
  try {
    await assert.rejects(writeCollection(beforeEdit, replaceSleepSession(beforeEdit.items, "night", replacement.blocks), undefined, true));
    assert(requests.indexOf("DELETE") >= 0 && requests.indexOf("DELETE") < requests.indexOf("POST"));
  } finally {
    globalThis.fetch = fetch;
  }
  const partial = await loadCollection<import("../../src/lib/types").TimeEntry>(collection);
  assert.equal(sleepSessions(partial.items)[0].minutes, 30);
  await writeCollection(partial, replaceSleepSession(partial.items, "night", replacement.blocks), "night");
  const repaired = await loadCollection<import("../../src/lib/types").TimeEntry>(collection);
  assert.equal(sleepSessions(repaired.items)[0].minutes, 420);
  assert.equal(repaired.items.filter((item) => item.categoryId === "sleep").length, 1);
});
