import { expect, test } from "@playwright/test";

/**
 * The webServer in playwright.config.ts runs against mock Supabase credentials (no real
 * database), and this sandbox can't launch a current browser build anyway — so this spec stubs
 * the Turnstile widget (there's no site key configured for the test server, and the real
 * widget needs network access regardless) and the two network calls the form makes: the course
 * search against Supabase's REST API, and the submission POST to /api/requests. It verifies the
 * form's client-side behaviour (search → select → submit → success state), not a real backend.
 * Full verification (actual insert, duplicate-request handling, RLS) needs a live Supabase
 * project — see the route's Vitest tests for the handler logic itself.
 */
test("submitting the request form shows a success state", async ({ page }) => {
  // Printed to the test runner's stdout (visible directly in the CI log, no artifact needed) so
  // a hang here is diagnosable without re-running — this test has been flaky in CI in a way that
  // didn't reproduce locally, likely tied to the real current Chromium build CI installs.
  page.on("console", (m) => console.log(`[console:${m.type()}] ${m.text()}`));
  page.on("pageerror", (e) => console.log(`[pageerror] ${e.message}`));
  page.on("requestfailed", (r) => console.log(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));

  // Stand in for the Cloudflare Turnstile widget. Defined *inside* the mocked script body (not
  // via addInitScript) so `window.turnstile` only exists once the script has actually executed —
  // matching how the real script behaves and how next/script's `onReady` decides the script has
  // loaded, rather than racing an init-script against that callback.
  await page.route("https://challenges.cloudflare.com/turnstile/v0/api.js", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: `window.turnstile = {
        render: function (container, options) {
          options.callback("test-token");
          return "mock-widget-id";
        },
        reset: function () {},
      };`,
    }),
  );

  await page.route("**/rest/v1/course_cards*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([{ id: "11111111-1111-4111-8111-111111111111", title: "Learn Testing", slug: "learn-testing" }]),
    }),
  );

  await page.route("**/api/requests", (route) =>
    route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ ok: true }) }),
  );

  await page.goto("/request", { timeout: 20_000 });

  await page.getByLabel("Email").fill("student@example.com", { timeout: 20_000 });

  // Wait for the mocked course_cards response to actually land before looking for the rendered
  // result — decouples "did the network call happen" from "did the UI pick it up", so a failure
  // here points at the right half of the stack instead of a generic timeout on the button.
  const searchResponse = page.waitForResponse((r) => r.url().includes("/rest/v1/course_cards"), {
    timeout: 20_000,
  });
  await page.getByPlaceholder("Search for a course by title…").fill("Learn", { timeout: 20_000 });
  await searchResponse;

  await page.getByRole("button", { name: "Learn Testing" }).click({ timeout: 20_000 });
  await page.getByLabel(/I have read and accept/).check({ timeout: 20_000 });

  const submitResponse = page.waitForResponse((r) => r.url().includes("/api/requests"), { timeout: 20_000 });
  await page.getByRole("button", { name: "Submit request" }).click({ timeout: 20_000 });
  await submitResponse;

  await expect(page.getByRole("status")).toContainText("Thanks", { timeout: 20_000 });
});
