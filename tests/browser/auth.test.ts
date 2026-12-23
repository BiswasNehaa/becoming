import assert from "node:assert/strict";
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

async function openApp({ theme = "light" }: { theme?: "light" | "dark" } = {}) {
  const state = { password: "old-password-1", recoverRequests: [] as Record<string, unknown>[], passwordUpdates: [] as string[], signups: 0 };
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
