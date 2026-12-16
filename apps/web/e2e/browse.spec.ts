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

test("an unknown category path 404s", async ({ page }) => {
  const response = await page.goto("/categories/does-not-exist");
  expect(response?.status()).toBe(404);
});

test("an unknown course slug 404s", async ({ page }) => {
  const response = await page.goto("/courses/does-not-exist");
  expect(response?.status()).toBe(404);
});

test("popular and recent listing pages render", async ({ page }) => {
  await page.goto("/popular");
  await expect(page.getByRole("heading", { name: "Popular courses" })).toBeVisible();

  await page.goto("/recent");
  await expect(page.getByRole("heading", { name: "Recently updated" })).toBeVisible();
});
