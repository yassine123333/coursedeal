import { expect, test } from "@playwright/test";

test("the header search form submits to /search?q=", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Search courses").fill("python");
  await page.getByLabel("Search courses").press("Enter");
  await expect(page).toHaveURL(/\/search\?q=python/);
  await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
});

test("search with no query prompts for a term", async ({ page }) => {
  await page.goto("/search");
  await expect(page.getByText("Enter a search term in the header to find courses.")).toBeVisible();
});

test("search with a query shows a no-results message when nothing matches", async ({ page }) => {
  await page.goto("/search?q=zzzznonexistentcoursezzzz");
  await expect(page.getByText(/No results for/)).toBeVisible();
});
