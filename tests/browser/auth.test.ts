import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, afterEach, before, test } from "node:test";
import { chromium, type Browser, type BrowserContext, type Page, type Route } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";

// Runs the app in hosted mode against a fake Supabase that only exists inside
// the browser context, so no real account or network is involved.
const SUPABASE = "http://supabase.test";
const EMAIL = "friend@example.test";
let server: ViteDevServer;
let browser: Browser;
let base: string;
const contexts: BrowserContext[] = [];

before(async () => {
  process.env.VITE_SUPABASE_URL = SUPABASE;
  process.env.VITE_SUPABASE_ANON_KEY = "test-anon-key";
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

function token(sub: string) {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub, email: EMAIL, aud: "authenticated", role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })}.signature`;
}

const user = { id: "user-1", aud: "authenticated", role: "authenticated", email: EMAIL, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };

function session() {
  return { access_token: token(user.id), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "refresh", user };
}

type StoredRecord = { collection: string; id: string; data: unknown };

/** Mimic PostgREST's keyset paging for the export query. */
function exportPage(records: StoredRecord[], url: URL): StoredRecord[] {
  const sorted = [...records].sort((a, b) => a.collection.localeCompare(b.collection) || a.id.localeCompare(b.id));
  const after = /collection\.gt\."(.*?)",and\(collection\.eq\."(.*?)",id\.gt\."(.*?)"\)/.exec(url.searchParams.get("or") ?? "");
  const remaining = after ? sorted.filter((r) => r.collection > after[2] || (r.collection === after[2] && r.id > after[3])) : sorted;
  return remaining.slice(0, Number(url.searchParams.get("limit") ?? remaining.length));
}

async function openApp({ theme = "light", records = [] }: { theme?: "light" | "dark"; records?: StoredRecord[] } = {}) {
  const state = { password: "old-password-1", recoverRequests: [] as Record<string, unknown>[], passwordUpdates: [] as string[], signups: 0, exportRequests: 0 };
  const context = await browser.newContext({ viewport: { width: 360, height: 820 }, serviceWorkers: "block" });
  contexts.push(context);
  await context.addInitScript((value) => localStorage.setItem("becoming:theme", value), theme);
  await context.route("**/*", async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === base) return route.continue();
    if (url.origin !== SUPABASE) return route.abort();
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body, headers: { "access-control-allow-origin": "*" } });
    if (request.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    }
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
      const body = request.postDataJSON() as { email: string; password: string };
      if (body.email === EMAIL && body.password === state.password) return json(session());
      return json({ code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
    }
    if (url.pathname === "/auth/v1/signup") {
      state.signups++;
      return json({ code: 422, msg: "Signups not allowed for this instance" }, 422);
    }
    if (url.pathname === "/auth/v1/recover") {
      state.recoverRequests.push({ ...(request.postDataJSON() as object), redirect_to: url.searchParams.get("redirect_to") });
      return json({});
    }
    if (url.pathname === "/auth/v1/user") {
      const auth = request.headers().authorization ?? "";
      if (auth.includes("expired")) return json({ code: 401, msg: "invalid JWT" }, 401);
      if (request.method() === "PUT") {
        const { password } = request.postDataJSON() as { password: string };
        state.passwordUpdates.push(password);
        state.password = password;
      }
      return json(user);
    }
    if (url.pathname === "/auth/v1/logout") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } });
    if (url.pathname === "/rest/v1/records" && url.searchParams.get("select") === "collection,id,data") {
      state.exportRequests++;
      assert.equal(url.searchParams.get("user_id"), `eq.${user.id}`);
      return route.fulfill({ status: 200, json: exportPage(records, url), headers: { "access-control-allow-origin": "*" } });
    }
    if (url.pathname.startsWith("/rest/v1/")) {
      return route.fulfill({ status: 200, json: [], headers: { "access-control-allow-origin": "*", "content-range": "*/0" } });
    }
    return json({ msg: `Unexpected ${request.method()} ${url.pathname}` }, 404);
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8_000);
  return { page, state };
}

async function fits(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}

for (const theme of ["light", "dark"] as const) {
  test(`sign-in has no public sign-up and can send a reset link at 360px in ${theme}`, async () => {
    const { page, state } = await openApp({ theme });
    await page.goto(base);
    await page.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
    assert.equal(await page.getByText(/create an account|sign up/i).count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("dark")), theme === "dark");
    assert(await fits(page));

    await page.getByLabel("Email", { exact: true }).fill(EMAIL);
    await page.getByLabel("Password", { exact: true }).fill("wrong-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText("Invalid login credentials", { exact: true }).waitFor();

    await page.getByRole("button", { name: "Forgot password?", exact: true }).click();
    await page.getByRole("heading", { name: "Reset your password", exact: true }).waitFor();
    assert.equal(await page.getByLabel("Email", { exact: true }).inputValue(), EMAIL);
    await page.getByRole("button", { name: "Send reset link", exact: true }).click();
    await page.getByText(/If that email has an account, a reset link is on its way/).waitFor();
    assert.equal(state.recoverRequests.length, 1);
    assert.equal(state.recoverRequests[0].email, EMAIL);
    assert.equal(state.recoverRequests[0].redirect_to, `${base}/reset-password`);
    assert.equal(state.signups, 0);
    assert(await fits(page));
  });
}

test("a reset link sets a new password and continues into the app", async () => {
  const { page, state } = await openApp();
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  await page.goto(`${base}/reset-password#access_token=${token(user.id)}&expires_at=${expiresAt}&expires_in=3600&refresh_token=refresh&token_type=bearer&type=recovery`);
  await page.getByRole("heading", { name: "Choose a new password", exact: true }).waitFor();
  await page.getByLabel("New password", { exact: true }).fill("new-password-1");
  await page.getByLabel("Repeat new password", { exact: true }).fill("new-password-2");
  await page.getByRole("button", { name: "Save new password", exact: true }).click();
  await page.getByText("The two new passwords don't match.", { exact: true }).waitFor();
  assert.deepEqual(state.passwordUpdates, []);
  await page.getByLabel("Repeat new password", { exact: true }).fill("new-password-1");
  await page.getByRole("button", { name: "Save new password", exact: true }).click();
  await page.waitForURL(`${base}/`);
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  assert.deepEqual(state.passwordUpdates, ["new-password-1"]);
  assert.equal(await page.getByRole("heading", { name: "Choose a new password" }).count(), 0);
});

test("an expired reset link falls back to sign-in, which then opens the app normally", async () => {
  const { page } = await openApp();
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  await page.goto(`${base}/reset-password#access_token=expired&expires_at=${expiresAt}&expires_in=3600&refresh_token=refresh&token_type=bearer&type=recovery`);
  await page.getByText(/This reset link has expired or was already used/).waitFor();
  assert.equal(new URL(page.url()).pathname, "/");
  await page.getByLabel("Email", { exact: true }).fill(EMAIL);
  await page.getByLabel("Password", { exact: true }).fill("old-password-1");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Account and password", exact: true }).waitFor();
  assert.equal(await page.getByRole("heading", { name: "Choose a new password" }).count(), 0);
});

test("changing the password checks the current one first", async () => {
  const { page, state } = await openApp({ theme: "dark" });
  await page.goto(base);
  await page.getByLabel("Email", { exact: true }).fill(EMAIL);
  await page.getByLabel("Password", { exact: true }).fill("old-password-1");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Account and password", exact: true }).click();
  await page.getByLabel("Current password", { exact: true }).waitFor();
  await page.locator("main").getByText(EMAIL, { exact: true }).waitFor();
  assert(await fits(page));

  await page.getByLabel("Current password", { exact: true }).fill("not-my-password");
  await page.getByLabel("New password", { exact: true }).fill("brand-new-pass");
  await page.getByLabel("Repeat new password", { exact: true }).fill("brand-new-pass");
  await page.getByRole("button", { name: "Change password", exact: true }).click();
  await page.getByText("Your current password is incorrect.", { exact: true }).waitFor();
  assert.deepEqual(state.passwordUpdates, []);

  await page.getByLabel("Current password", { exact: true }).fill("old-password-1");
  await page.getByRole("button", { name: "Change password", exact: true }).click();
  await page.getByText(/Password changed/).waitFor();
  assert.deepEqual(state.passwordUpdates, ["brand-new-pass"]);
  assert.equal(await page.getByLabel("Current password", { exact: true }).inputValue(), "");
});

test("the export downloads every record across collections, read in pages", async () => {
  const records: StoredRecord[] = [
    ...Array.from({ length: 1500 }, (_, i) => ({ collection: "time_entries", id: `t-${String(i).padStart(4, "0")}`, data: { id: `t-${i}`, date: "2026-12-01" } })),
    ...Array.from({ length: 600 }, (_, i) => ({ collection: "food_entries", id: `f-${String(i).padStart(4, "0")}`, data: { id: `f-${i}`, name: i === 0 ? "=cmd" : "dal" } })),
    { collection: "cycle_days", id: "cycle-2026-12-24", data: { id: "cycle-2026-12-24", date: "2026-12-24", restDay: true } },
  ];
  const { page, state } = await openApp({ records });
  await page.goto(base);
  await page.getByLabel("Email", { exact: true }).fill(EMAIL);
  await page.getByLabel("Password", { exact: true }).fill("old-password-1");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.goto(`${base}/analysis`);
  await page.getByText("Everything you log is kept", { exact: false }).waitFor();
  assert.equal(await page.getByText(/Clean up|older than/).count(), 0);
  assert(await fits(page));

  const [json] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download JSON", exact: true }).click()]);
  assert.match(json.suggestedFilename(), /^becoming-export-\d{4}-\d{2}-\d{2}\.json$/);
  const parsed = JSON.parse(await readFile(await json.path(), "utf-8"));
  assert.equal(parsed.collections.time_entries.length, 1500);
  assert.equal(parsed.collections.food_entries.length, 600);
  assert.deepEqual(parsed.collections.cycle_days, [records.at(-1)?.data]);
  assert.equal(state.exportRequests, 4);
  await page.getByText("Downloaded 2101 records as JSON.", { exact: true }).waitFor();

  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download CSV", exact: true }).click()]);
  const text = await readFile(await csv.path(), "utf-8");
  const lines = text.replace(/^\uFEFF/, "").trimEnd().split("\r\n");
  assert.equal(lines.length, 2102);
  assert.equal(lines[0], "collection,id,date,data");
  assert(lines.some((line) => line.startsWith("cycle_days,cycle-2026-12-24,2026-12-24,")));
});
