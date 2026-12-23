import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";

import { applyCollectionChanges, matchesExpectedRecord, type ConditionalCollectionChanges, type WithId } from "../../src/lib/collectionChanges";

type Row = WithId & Record<string, unknown>;
let server: ViteDevServer;
let browser: Browser;
let base: string;
const contexts: BrowserContext[] = [];

before(async () => {
  process.env.VITE_SUPABASE_URL = "";
  process.env.VITE_SUPABASE_ANON_KEY = "";
  server = await createServer({ envDir: false, server: { host: "127.0.0.1", port: 0 } });
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === "object");
  base = `http://127.0.0.1:${address.port}`;
  const executablePath = process.env.TEST_BROWSER_EXECUTABLE;
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: "chrome" });
});

afterEach(async () => {
  await Promise.all(contexts.splice(0).map((context) => context.close()));
});

after(async () => {
  await browser?.close();
  await server?.close();
});

async function openApp(initial: Record<string, Row[]> = {}) {
  const rows = new Map(Object.entries(initial));
  const failedWrites = new Set<string>();
  const delayedResponses = new Map<string, Promise<void>>();
  const writes: { collection: string; changes: ConditionalCollectionChanges<Row> }[] = [];
  const context = await browser.newContext({
    viewport: { width: 360, height: 820 },
    timezoneId: "America/Los_Angeles",
    serviceWorkers: "block",
  });
  contexts.push(context);
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    const collection = /^\/api\/collections\/([\w-]+)$/.exec(url.pathname)?.[1];
    if (!collection) return route.continue();
    const current = rows.get(collection) ?? [];
    if (route.request().method() === "PATCH") {
      const changes = route.request().postDataJSON() as ConditionalCollectionChanges<Row>;
      writes.push({ collection, changes });
      if (failedWrites.has(collection)) return route.fulfill({ status: 503, json: { error: "Test write unavailable" } });
      if (changes.expected !== undefined && !matchesExpectedRecord(current, changes.upserts[0].id, changes.expected)) {
        return route.fulfill({ status: 409, json: { error: "Record changed" } });
      }
      const saved = applyCollectionChanges(current, changes);
      rows.set(collection, saved);
      await delayedResponses.get(collection);
      await route.fulfill({ json: saved });
    } else {
      await route.fulfill({ json: current });
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8_000);
  await page.clock.setFixedTime(new Date("2026-12-24T01:00:00+05:30"));
  return { page, context, rows, failedWrites, delayedResponses, writes };
}

async function setTimes(page: Page, start: string, end: string) {
  await page.getByLabel("From", { exact: true }).fill(start);
  await page.getByLabel("To", { exact: true }).fill(end);
}

function patchResponse(page: Page, collection: string) {
  return page.waitForResponse((response) => response.url() === `${base}/api/collections/${collection}` && response.request().method() === "PATCH");
}

test("crossing 4 AM stays on the selected date and an edit can move it past midnight", async () => {
  const { page, rows } = await openApp();
  await page.goto(base);
  await setTimes(page, "03:00", "10:00");
  await page.getByRole("button", { name: "Add entry", exact: true }).click();
  await page.getByText("4am–10am", { exact: true }).waitFor();
  assert.equal(rows.get("time_entries")?.[0].date, "2026-12-23");

  await page.getByRole("button", { name: "Edit entry", exact: true }).click();
  await setTimes(page, "03:00", "11:00");
  const edit = patchResponse(page, "time_entries");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  assert((await edit).ok());
  assert.equal(rows.get("time_entries")?.[0].date, "2026-12-23");

  await page.getByRole("button", { name: "Previous day", exact: true }).click();
  await page.getByText("3am–4am", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Edit entry", exact: true }).click();
  await setTimes(page, "02:30", "11:00");
  const earlyEdit = patchResponse(page, "time_entries");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  assert((await earlyEdit).ok());
  assert.equal(rows.get("time_entries")?.[0].date, "2026-12-23");
  await page.getByRole("button", { name: "Today", exact: true }).click();

  await page.getByRole("button", { name: "Add entry", exact: true }).waitFor();
  await setTimes(page, "23:00", "23:30");
  await page.getByRole("button", { name: "Add entry", exact: true }).click();
  const late = page.locator("li").filter({ hasText: "11pm–11:30pm" });
  await late.getByRole("button", { name: "Edit entry", exact: true }).click();
  await setTimes(page, "00:30", "01:00");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.getByText("12:30am–1am", { exact: true }).waitFor();
  assert.equal(rows.get("time_entries")?.find((row) => row.startMin === 30)?.date, "2026-12-24");
});

test("a failed calendar save keeps the dialog and its draft open", async () => {
  const { page, failedWrites, rows } = await openApp();
  failedWrites.add("calendar_events");
  await page.goto(`${base}/calendar`);
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const title = dialog.getByPlaceholder("Team meeting");
  await title.fill("Keep this event");
  await dialog.getByRole("button", { name: "Add event", exact: true }).click();
  await dialog.getByText(/Couldn't save calendar events/).waitFor();
  assert.equal(await title.inputValue(), "Keep this event");
  failedWrites.delete("calendar_events");
  await dialog.getByRole("button", { name: "Add event", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(rows.get("calendar_events")?.[0].title, "Keep this event");
});

test("failed reminder markers are retried without another notification, including after reload", async () => {
  const { page, failedWrites, rows } = await openApp({ reminders: [{ id: "reminder", label: "Take a break", time: "00:00" }] });
  failedWrites.add("reminders");
  await page.addInitScript(`
    let delivered = 0;
    window.Notification = function () { delivered++; };
    window.Notification.permission = "granted";
    Object.defineProperty(window, "deliveredForTest", { get: () => delivered });
  `);
  await page.clock.install({ time: new Date("2026-12-24T01:00:00+05:30") });
  await page.goto(`${base}/reminders`);
  await page.getByText(/Couldn't save reminders/).waitFor();
  assert.equal(await page.evaluate("window.deliveredForTest"), 1);
  const retry = patchResponse(page, "reminders");
  await page.clock.fastForward(31_000);
  assert.equal((await retry).status(), 503);
  assert.equal(await page.evaluate("window.deliveredForTest"), 1);

  await page.reload();
  await page.getByText(/Couldn't save reminders/).waitFor();
  assert.equal(await page.evaluate("window.deliveredForTest"), 0);
  failedWrites.delete("reminders");
  const recover = patchResponse(page, "reminders");
  await page.clock.fastForward(31_000);
  assert((await recover).ok());
  assert.equal(rows.get("reminders")?.[0].lastNotifiedDate, "2026-12-24");
  assert.equal(await page.evaluate("window.deliveredForTest"), 0);
});

test("Quick log discard after a partial save keeps only the items already saved", async () => {
  const { page, failedWrites, rows } = await openApp();
  failedWrites.add("water_entries");
  await page.goto(`${base}/quick-log`);
  const input = page.locator("textarea");
  await input.fill(JSON.stringify({ todos: [{ text: "Saved task" }], water: [{ date: "2026-12-23", ml: 250 }] }));
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  assert.equal(rows.has("todos"), false);
  await page.getByRole("button", { name: "Save 2 items", exact: true }).click();
  await page.getByRole("button", { name: "Retry save", exact: true }).waitFor();
  await page.getByRole("button", { name: "Discard", exact: true }).click();
  assert.equal(await input.inputValue(), "");
  assert.equal(rows.get("todos")?.[0].text, "Saved task");
  assert.equal(rows.has("water_entries"), false);
  assert.equal(await page.getByRole("button", { name: "Retry save", exact: true }).count(), 0);
});

test("a failed reading session can be retried after reload without another book update", async () => {
  const { page, failedWrites, rows, writes } = await openApp();
  failedWrites.add("books");
  failedWrites.add("reading_sessions");
  await page.goto(`${base}/reading`);
  await page.getByPlaceholder("The Creative Act").fill("Test book");
  await page.locator('input[type="number"]').nth(1).fill("12");
  await page.getByRole("button", { name: "Add book", exact: true }).click();
  await page.getByText(/Couldn't save books/).waitFor();
  assert.equal(await page.getByPlaceholder("The Creative Act").inputValue(), "Test book");
  assert.equal(writes.some((write) => write.collection === "reading_sessions"), false);
  failedWrites.delete("books");
  await page.getByRole("button", { name: "Add book", exact: true }).click();
  await page.getByText(/Couldn't save reading sessions/).waitFor();
  assert.equal(rows.get("books")?.[0].currentPage, 12);
  const attempted = writes.find((write) => write.collection === "reading_sessions")?.changes.upserts[0];
  assert(attempted);
  assert.equal(attempted.pagesRead, 12);

  await page.reload();
  failedWrites.delete("reading_sessions");
  await page.getByRole("button", { name: "Retry reading sessions", exact: true }).click();
  await page.getByRole("button", { name: "Retry reading sessions", exact: true }).waitFor({ state: "hidden" });
  assert.deepEqual(rows.get("reading_sessions"), [attempted]);
  const bookWrites = writes.filter((write) => write.collection === "books");
  assert.equal(bookWrites.length, 2);
  assert.equal(bookWrites[0].changes.upserts[0].id, bookWrites[1].changes.upserts[0].id);
});

test("running fields, failure recovery, and the linked focus work at 360px in both themes", async () => {
  const { page, failedWrites, rows } = await openApp({
    practices: [{ id: "movement", label: "Physical Activity", color: "#78a176", icon: "footprints", isFocus: true, targetMinutes: 25 }],
  });
  failedWrites.add("exercise_entries");
  await page.goto(`${base}/health`);
  await page.getByLabel("Activity", { exact: true }).fill("Run");
  await page.getByLabel("Distance (km)", { exact: true }).fill("5");
  await page.getByLabel("Total minutes", { exact: true }).fill("30");
  await page.getByLabel("Effort (1–10)", { exact: true }).fill("7");
  await page.getByLabel("Run min / interval", { exact: true }).fill("1");
  await page.getByLabel("Walk min / interval", { exact: true }).fill("2");
  await page.getByLabel("Repeats", { exact: true }).fill("6");
  await page.getByText("Pace: 6:00 /km", { exact: true }).waitFor();

  await page.getByRole("button", { name: "Add exercise", exact: true }).click();
  await page.getByText(/Couldn't save exercise entries/).waitFor();
  assert.equal(await page.getByLabel("Distance (km)", { exact: true }).inputValue(), "5");
  assert.equal(await page.getByLabel("Repeats", { exact: true }).inputValue(), "6");
  failedWrites.delete("exercise_entries");
  await page.getByRole("button", { name: "Add exercise", exact: true }).click();
  await page.getByText("5 km · 6:00 /km · Effort 7/10", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Edit exercise", exact: true }).click();
  assert.equal(await page.getByLabel("Walk min / interval", { exact: true }).inputValue(), "2");
  await page.getByLabel("Distance (km)", { exact: true }).fill("6");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.getByText("6 km · 5:00 /km · Effort 7/10", { exact: true }).waitFor();
  assert.equal(rows.get("exercise_entries")?.length, 1);

  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.getByRole("button", { name: "Use dark theme", exact: true }).click();
    const viewport = await page.evaluate(() => ({
      width: window.innerWidth,
      dark: document.documentElement.classList.contains("dark"),
      overflow: [...document.querySelectorAll("main .glass-panel")].some((card) => card.getBoundingClientRect().right > window.innerWidth),
    }));
    assert.deepEqual(viewport, { width: 360, dark: theme === "dark", overflow: false });
  }

  await page.goto(base);
  await page.getByText("Scheduled 1 · Done 1", { exact: true }).waitFor();
  await page.getByText("1/7", { exact: true }).waitFor();
  assert.equal(rows.has("time_entries"), false);

  await page.goto(`${base}/health`);
  await page.getByRole("button", { name: "Delete exercise", exact: true }).click();
  await page.getByText(/Nothing logged yet/).waitFor();
  await page.getByRole("button", { name: "Previous day", exact: true }).click();
  await page.getByLabel("Activity", { exact: true }).fill("Run");
  const backdated = patchResponse(page, "exercise_entries");
  await page.getByRole("button", { name: "Add exercise", exact: true }).click();
  assert((await backdated).ok());
  assert.equal(rows.get("exercise_entries")?.[0].date, "2026-12-22");
  assert.equal(rows.get("exercise_entries")?.[0].run, undefined);

  await page.goto(base);
  await page.getByText("Scheduled 1 · Done 0", { exact: true }).waitFor();
});

test("the running plan keeps a failed start-date draft, persists repeats, and never edits logged runs", async () => {
  const runs = [{ id: "logged-run", date: "2026-12-23", activity: "Run", durationMin: 28, caloriesBurned: 0 }];
  const { page, rows, writes, failedWrites } = await openApp({ exercise_entries: runs });
  await page.goto(base);
  await page.getByText("Starts on December 24, 2026", { exact: true }).waitFor();
  assert.equal(writes.length, 0);

  failedWrites.add("running_plan");
  await page.getByRole("button", { name: "Edit start date", exact: true }).click();
  const startDate = page.getByLabel("Start date", { exact: true });
  await startDate.fill("2026-12-23");
  await page.getByRole("button", { name: "Save start date", exact: true }).click();
  await page.getByText(/Couldn't save running plan/).waitFor();
  assert.equal(await startDate.inputValue(), "2026-12-23");
  assert(!rows.has("running_plan"));

  failedWrites.delete("running_plan");
  await page.getByRole("button", { name: "Save start date", exact: true }).click();
  await page.getByText("Week 1 of 8 · Day 1 of 7", { exact: true }).waitFor();
  await page.getByText("Easy walk", { exact: true }).waitFor();
  await page.getByText("Runs done this week: 1 / 3", { exact: true }).waitFor();
  const repeat = page.getByRole("button", { name: "Repeat this week", exact: true });
  for (const length of [1, 2]) {
    const saved = patchResponse(page, "running_plan");
    await repeat.click();
    assert((await saved).ok());
    assert.deepEqual(rows.get("running_plan")?.[0].repeatedWeeks, Array(length).fill(1));
  }
  const undo = patchResponse(page, "running_plan");
  await page.getByRole("button", { name: "Undo repeat", exact: true }).click();
  assert((await undo).ok());
  assert.deepEqual(rows.get("running_plan"), [{ id: "default", startDate: "2026-12-23", repeatedWeeks: [1] }]);

  await page.clock.setFixedTime(new Date("2026-12-31T02:00:00+05:30"));
  await page.reload();
  await page.getByText("Week 1 of 8 · Day 1 of 7 · Repeat 1", { exact: true }).waitFor();
  await page.getByText("Runs done this week: 0 / 3", { exact: true }).waitFor();
  assert.deepEqual(rows.get("exercise_entries"), runs);
  assert(writes.every((request) => request.collection === "running_plan"));
});

test("the running plan rolls over at 4 AM and opens a prefilled run without saving it", async () => {
  const { page, rows, writes } = await openApp();
  await page.clock.install({ time: new Date("2026-12-25T03:59:00+05:30") });
  await page.goto(base);
  await page.getByText("Easy walk", { exact: true }).waitFor();
  await page.clock.fastForward(61_000);
  await page.getByText("Week 1 of 8 · Day 2 of 7", { exact: true }).waitFor();
  await page.getByText("Run 1 min, walk 2 min ×6, plus 5 min walk before and after.", { exact: true }).waitFor();
  await page.getByText("Stop and get medical help for chest pain, fainting or unusual breathlessness.", { exact: true }).waitFor();

  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.getByRole("button", { name: "Use dark theme", exact: true }).click();
    const viewport = await page.evaluate(() => ({
      width: window.innerWidth,
      dark: document.documentElement.classList.contains("dark"),
      overflow: [...document.querySelectorAll("main .glass-panel")].some((card) => card.getBoundingClientRect().right > window.innerWidth),
    }));
    assert.deepEqual(viewport, { width: 360, dark: theme === "dark", overflow: false });
  }

  // Still the same tracking day at 2 AM on the next calendar date.
  await page.clock.setSystemTime(new Date("2026-12-26T02:00:00+05:30"));
  await page.getByRole("button", { name: "Mark done", exact: true }).click();
  await page.getByText("Log planned run", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("Activity", { exact: true }).inputValue(), "Run");
  assert.equal(await page.getByLabel("Total minutes", { exact: true }).inputValue(), "28");
  assert.equal(await page.getByLabel("Run min / interval", { exact: true }).inputValue(), "1");
  assert.equal(await page.getByLabel("Walk min / interval", { exact: true }).inputValue(), "2");
  assert.equal(await page.getByLabel("Repeats", { exact: true }).inputValue(), "6");
  assert.equal(writes.length, 0);

  await page.getByRole("button", { name: "Add exercise", exact: true }).click();
  await page.getByText("Log exercise", { exact: true }).waitFor();
  assert.equal(rows.get("exercise_entries")?.[0].date, "2026-12-25");
  assert.equal(rows.get("exercise_entries")?.[0].durationMin, 28);
  assert.deepEqual(rows.get("exercise_entries")?.[0].run, { runIntervalMin: 1, walkIntervalMin: 2, repeats: 6 });

  await page.goto(base);
  await page.getByText("Runs done this week: 1 / 3", { exact: true }).waitFor();
  await page.getByText("Run logged today", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Mark done", exact: true }).count(), 0);
  assert.equal(writes.length, 1);
  assert(!rows.has("time_entries"));
});

test("a stale running plan cannot replace a start date saved by another tab", async () => {
  const { page, context, rows } = await openApp({
    running_plan: [{ id: "default", startDate: "2026-12-24", repeatedWeeks: [] }],
  });
  const stale = await context.newPage();
  stale.setDefaultTimeout(8_000);
  for (const tab of [page, stale]) {
    await tab.clock.setFixedTime(new Date("2026-12-25T12:00:00+05:30"));
    await tab.goto(base);
    await tab.getByText("Week 1 of 8 · Day 2 of 7", { exact: true }).waitFor();
  }
  await page.getByRole("button", { name: "Edit start date", exact: true }).click();
  await page.getByLabel("Start date", { exact: true }).fill("2026-12-23");
  await page.getByRole("button", { name: "Save start date", exact: true }).click();
  await page.getByText("Week 1 of 8 · Day 3 of 7", { exact: true }).waitFor();

  const repeat = stale.getByRole("button", { name: "Repeat this week", exact: true });
  await repeat.click();
  await stale.getByText(/The record changed in another tab/).waitFor();
  await stale.getByText("Week 1 of 8 · Day 3 of 7", { exact: true }).waitFor();
  assert.deepEqual(rows.get("running_plan"), [{ id: "default", startDate: "2026-12-23", repeatedWeeks: [] }]);
  await repeat.click();
  await stale.getByRole("button", { name: "Undo repeat", exact: true }).waitFor();
  assert.deepEqual(rows.get("running_plan"), [{ id: "default", startDate: "2026-12-23", repeatedWeeks: [1] }]);
});

test("saving a planned run in the background leaves the user on the new page", async () => {
  const { page, rows, delayedResponses } = await openApp();
  const { promise, resolve } = Promise.withResolvers<void>();
  delayedResponses.set("exercise_entries", promise);
  try {
    await page.clock.setFixedTime(new Date("2026-12-25T12:00:00+05:30"));
    await page.goto(base);
    await page.getByRole("button", { name: "Mark done", exact: true }).click();
    const sent = page.waitForRequest((request) => request.url() === `${base}/api/collections/exercise_entries` && request.method() === "PATCH");
    await page.getByRole("button", { name: "Add exercise", exact: true }).click();
    await sent;
    await page.getByRole("link", { name: "Nutrition", exact: true }).click();
    await page.waitForURL(`${base}/nutrition`);

    const saved = patchResponse(page, "exercise_entries");
    resolve();
    const response = await saved;
    assert(response.ok());
    await response.finished();
    await page.evaluate(() => new Promise((settled) => requestAnimationFrame(() => requestAnimationFrame(settled))));
    assert.equal(page.url(), `${base}/nutrition`);
    assert.equal(rows.get("exercise_entries")?.length, 1);

    await page.goBack();
    await page.getByText("Log exercise", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("Activity", { exact: true }).inputValue(), "");
    assert.equal(rows.get("exercise_entries")?.length, 1);
  } finally {
    resolve();
  }
});

test("two planned-run forms save only one workout for the tracking date", async () => {
  const { page, context, rows, writes } = await openApp();
  const second = await context.newPage();
  for (const tab of [page, second]) {
    await tab.clock.setFixedTime(new Date("2026-12-25T12:00:00+05:30"));
    await tab.goto(base);
    await tab.getByRole("button", { name: "Mark done", exact: true }).click();
    await tab.getByText("Log planned run", { exact: true }).waitFor();
  }
  const responses = [page, second].map((tab) => patchResponse(tab, "exercise_entries"));
  await Promise.all([page, second].map((tab) => tab.getByRole("button", { name: "Add exercise", exact: true }).click()));
  assert.deepEqual((await Promise.all(responses)).map((response) => response.status()).sort(), [200, 409]);
  for (const tab of [page, second]) await tab.getByText("Log exercise", { exact: true }).waitFor();
  assert.equal(rows.get("exercise_entries")?.length, 1);
  assert.equal(rows.get("exercise_entries")?.[0].date, "2026-12-25");
  assert.equal(writes.filter(({ collection }) => collection === "exercise_entries").length, 2);
});

test("undo checks for activity logged from another tab before saving", async () => {
  const { page, context, rows, writes } = await openApp({
    running_plan: [{ id: "default", startDate: "2026-12-24", repeatedWeeks: [1] }],
  });
  const time = new Date("2026-12-30T12:00:00+05:30");
  await page.clock.setFixedTime(time);
  await page.goto(base);
  const undo = page.getByRole("button", { name: "Undo repeat", exact: true });
  await undo.waitFor();

  const second = await context.newPage();
  await second.clock.setFixedTime(time);
  await second.goto(`${base}/health`);
  await second.getByRole("button", { name: "Next day", exact: true }).click();
  await second.getByLabel("Activity", { exact: true }).fill("Run");
  await second.getByLabel("Total minutes", { exact: true }).fill("28");
  const saved = patchResponse(second, "exercise_entries");
  await second.getByRole("button", { name: "Add exercise", exact: true }).click();
  assert((await saved).ok());
  assert.equal(rows.get("exercise_entries")?.[0].date, "2026-12-31");

  await undo.click();
  await page.getByText(/The exercise log changed/).waitFor();
  await undo.waitFor({ state: "hidden" });
  assert.deepEqual(rows.get("running_plan")?.[0].repeatedWeeks, [1]);
  assert(!writes.some(({ collection }) => collection === "running_plan"));
});

test("Health rolls over at 4 AM while an open planned run keeps its original tracking date", async () => {
  const { page, rows } = await openApp();
  await page.clock.install({ time: new Date("2026-12-26T03:59:00+05:30") });
  await page.goto(base);
  await page.getByRole("button", { name: "Mark done", exact: true }).click();
  await page.getByText("Log planned run", { exact: true }).waitFor();
  await page.getByRole("heading", { name: "Friday, December 25", exact: true }).waitFor();
  await page.clock.fastForward(61_000);
  await page.getByRole("heading", { name: "Saturday, December 26", exact: true }).waitFor();
  await page.getByText("Friday, December 25", { exact: true }).waitFor();
  const saved = patchResponse(page, "exercise_entries");
  await page.getByRole("button", { name: "Add exercise", exact: true }).click();
  assert((await saved).ok());
  assert.equal(rows.get("exercise_entries")?.[0].date, "2026-12-25");
});

test("the dashboard can repeat Week 8 after completion and undo it before use", async () => {
  const { page, rows } = await openApp();
  await page.clock.setFixedTime(new Date("2027-03-10T12:00:00+05:30"));
  await page.goto(base);
  await page.getByText("Plan complete", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Repeat last week", exact: true }).click();
  await page.getByText("Week 8 of 8 · Day 1 of 7 · Repeat 1", { exact: true }).waitFor();
  assert.deepEqual(rows.get("running_plan")?.[0].finalWeekStarts, ["2027-03-10"]);
  await page.getByRole("button", { name: "Undo repeat", exact: true }).click();
  await page.getByText("Plan complete", { exact: true }).waitFor();
  assert(!rows.has("exercise_entries"));
});

test("an unsupported start date cannot be saved and an invalid stored date can be repaired", async () => {
  const { page, writes, rows } = await openApp({
    running_plan: [{ id: "default", startDate: "9999-12-31", repeatedWeeks: [1] }],
  });
  await page.goto(base);
  await page.getByText(/The saved start date is unsupported/).waitFor();
  await page.getByRole("button", { name: "Edit start date", exact: true }).click();
  const input = page.getByLabel("Start date", { exact: true });
  const save = page.getByRole("button", { name: "Save start date", exact: true });
  for (const date of ["9999-12-31", "10000-01-01"]) {
    await input.fill(date);
    assert.equal(await input.evaluate((element: HTMLInputElement) => element.checkValidity()), false);
    await save.click();
    assert.equal(writes.length, 0);
  }
  await input.fill("2026-12-23");
  await save.click();
  await page.getByText("Week 1 of 8 · Day 1 of 7", { exact: true }).waitFor();
  assert.equal(rows.get("running_plan")?.[0].startDate, "2026-12-23");
  assert.deepEqual(rows.get("running_plan")?.[0].repeatedWeeks, [1]);
});

for (const theme of ["light", "dark"]) {
  test(`body check-ins save, keep the draft on failure, edit, delete and show trends at 360px in ${theme}`, async () => {
    const older = { id: "body-2026-12-10", date: "2026-12-10", weightKg: 62, waistCm: 74 };
    const { page, rows, failedWrites } = await openApp({ body_logs: [older] });
    await page.clock.setFixedTime(new Date("2026-12-24T12:00:00+05:30"));
    await page.goto(`${base}/health`);
    if (theme === "dark") await page.getByRole("button", { name: "Use dark theme", exact: true }).click();
    const card = page.locator("#body");
    await card.getByText("It's been 14 days since your last check-in. Log one when it suits you.", { exact: true }).waitFor();
    assert.equal(await card.getByLabel("Date", { exact: true }).inputValue(), "2026-12-24");

    await card.getByRole("button", { name: "Save check-in", exact: true }).click();
    await card.getByText("Enter a weight, a waist measurement, or both.", { exact: true }).waitFor();
    await card.getByLabel("Weight (kg)", { exact: true }).fill("61.4");
    await card.getByLabel("Waist (cm)", { exact: true }).fill("73");
    failedWrites.add("body_logs");
    await card.getByRole("button", { name: "Save check-in", exact: true }).click();
    await page.getByText(/Couldn't save body logs/).waitFor();
    assert.equal(await card.getByLabel("Weight (kg)", { exact: true }).inputValue(), "61.4");
    failedWrites.delete("body_logs");
    await card.getByRole("button", { name: "Save check-in", exact: true }).click();
    await card.getByText("−0.6 kg since Dec 10", { exact: true }).waitFor();
    await card.getByText("−1 cm since Dec 10", { exact: true }).waitFor();
    assert.equal(await card.getByText(/since your last check-in/).count(), 0);
    assert.deepEqual(rows.get("body_logs")?.find(({ id }) => id === "body-2026-12-24"), { id: "body-2026-12-24", date: "2026-12-24", weightKg: 61.4, waistCm: 73 });

    const fits = await card.evaluate((el) => el.getBoundingClientRect().right <= window.innerWidth && el.scrollWidth <= el.clientWidth);
    assert.equal(fits, true);
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("dark")), theme === "dark");

    await card.getByRole("button", { name: "Edit check-in", exact: true }).last().click();
    assert.equal(await card.getByLabel("Weight (kg)", { exact: true }).inputValue(), "62");
    await card.getByLabel("Date", { exact: true }).fill("2026-12-11");
    await card.getByLabel("Waist (cm)", { exact: true }).fill("");
    await card.getByRole("button", { name: "Save check-in changes", exact: true }).click();
    await card.getByText("−0.6 kg since Dec 11", { exact: true }).waitFor();
    assert.deepEqual(rows.get("body_logs")?.map(({ id }) => id).sort(), ["body-2026-12-11", "body-2026-12-24"]);

    await card.getByRole("button", { name: "Delete check-in", exact: true }).first().click();
    await card.getByText("Logged Dec 11", { exact: true }).waitFor();
    assert.deepEqual(rows.get("body_logs")?.map(({ id }) => id), ["body-2026-12-11"]);
  });
}
