import { expect, test } from "@playwright/test";

/**
 * Home -> categories -> category -> course detail. With mock Supabase credentials (see
 * playwright.config.ts) there's no real data, so these assert on structure/empty-states rather
 * than specific course content — real-data verification happens against the live project.
 */
test("home links to the categories index", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("CourseDeal");
  await page.getByRole("link", { name: "Browse categories" }).click();
  await expect(page).toHaveURL("/categories");
  await expect(page.getByRole("heading", { name: "Categories" })).toBeVisible();
});

// Under Cache Components, the root layout streams as a static shell before the page's
// notFound() check runs, so the HTTP status intentionally stays 200 (Next.js's documented
// behavior — see app/api-reference/file-conventions/loading.md "Status codes"). It adds a
// `noindex` meta tag instead, which is what actually matters for SEO; assert on that plus the
// rendered 404 content rather than the raw status code.
test("an unknown category path renders the 404 page", async ({ page }) => {
  await page.goto("/categories/does-not-exist");
  await expect(page.locator('meta[name="robots"][content="noindex"]')).toHaveCount(1);
  await expect(page.getByText("This page could not be found.")).toBeVisible();
});

test("an unknown course slug renders the 404 page", async ({ page }) => {
  await page.goto("/courses/does-not-exist");
  await expect(page.locator('meta[name="robots"][content="noindex"]')).toHaveCount(1);
  await expect(page.getByText("This page could not be found.")).toBeVisible();
});

test("popular and recent listing pages render", async ({ page }) => {
  await page.goto("/popular");
  await expect(page.getByRole("heading", { name: "Popular courses" })).toBeVisible();

  await page.goto("/recent");
  await expect(page.getByRole("heading", { name: "Recently updated" })).toBeVisible();
});
