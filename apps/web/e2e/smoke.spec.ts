import { expect, test } from "@playwright/test";

test("homepage renders the hero", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "CourseDeal" })).toBeVisible();
});
