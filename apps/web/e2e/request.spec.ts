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
  // Stand in for the Cloudflare Turnstile widget: render a token immediately.
  await page.addInitScript(() => {
    (window as unknown as { turnstile: unknown }).turnstile = {
      render: (container: HTMLElement, options: { callback: (token: string) => void }) => {
        options.callback("test-token");
        return "mock-widget-id";
      },
      reset: () => {},
    };
  });

  // Avoid depending on real network access to Cloudflare's CDN for the Turnstile script.
  await page.route("https://challenges.cloudflare.com/turnstile/v0/api.js", (route) =>
    route.fulfill({ status: 200, contentType: "application/javascript", body: "" }),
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

  await page.goto("/request");

  await page.getByLabel("Email").fill("student@example.com");
  await page.getByPlaceholder("Search for a course by title…").fill("Learn");
  await page.getByRole("button", { name: "Learn Testing" }).click();
  await page.getByLabel(/I have read and accept/).check();

  await page.getByRole("button", { name: "Submit request" }).click();

  await expect(page.getByRole("status")).toContainText("Thanks");
});
