import { expect, test } from "@playwright/test";

import { CHAMPIONS } from "../test/fixtures/champions";
import { SEASON_AWARDS, SEASON_GRID, SEASON_TEAMMATES } from "../test/fixtures/seasonReview";

import { E2E_API_ORIGIN, fulfillJson, mockBackend } from "./support/mockBackend";

test.beforeEach(async ({ page }) => {
  await mockBackend(page);
  const answers: Record<string, unknown> = {
    "": CHAMPIONS.season2026,
    "/awards": SEASON_AWARDS,
    "/results-grid": SEASON_GRID,
    "/teammates": SEASON_TEAMMATES,
  };
  for (const [suffix, body] of Object.entries(answers)) {
    await page.route(`${E2E_API_ORIGIN}/api/champions/2026${suffix}`, (route) => fulfillJson(route, body));
  }
});

test("the season in review: awards, the every-race grid and the teammate battles", async ({ page }) => {
  await page.goto("/race-control/champions/2026");

  await expect(page.getByRole("heading", { level: 2, name: "Season awards" })).toBeVisible();
  await expect(page.getByRole("list", { name: "2026 season awards" }).locator(":scope > li")).toHaveCount(5);

  const grid = page.getByRole("table", { name: "2026: Antonelli won 2 of 3 so far" });
  await expect(grid).toBeVisible();
  await expect(grid.getByTitle("Round 2, Chinese Grand Prix: did not take part")).toHaveCount(1);
  await expect(grid.getByRole("columnheader", { name: "ABD" })).toHaveClass(/text-rc-blue/);

  await expect(page.getByRole("list", { name: "2026 teammate battles" }).getByRole("listitem")).toHaveCount(2);
});

test("fits a phone: the grid scrolls inside its panel, the page does not", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/race-control/champions/2026");
  await expect(page.getByRole("table", { name: /Antonelli won/ })).toBeVisible();

  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
});
