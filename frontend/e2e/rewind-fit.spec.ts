import { expect, test } from "@playwright/test";

import { SEASON_2026 } from "../test/fixtures";
import { REWIND_R19 } from "../test/fixtures/rewind";

import { E2E_API_ORIGIN, fulfillJson, mockBackend } from "./support/mockBackend";

test("the order tower scrolls beside the lap chart instead of stretching the row", async ({ page }) => {
  await mockBackend(page);
  await page.route(`${E2E_API_ORIGIN}/api/schedule/*`, (route) => fulfillJson(route, SEASON_2026.schedule));
  await page.route(`${E2E_API_ORIGIN}/api/champions/*`, (route) => fulfillJson(route, SEASON_2026.winners));
  await page.route(`${E2E_API_ORIGIN}/api/race-control/rewind/2026/19`, (route) =>
    route.fulfill({ json: REWIND_R19, headers: { "access-control-allow-origin": "*" } }),
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/race-control/rewind?round=19");

  const tower = page.getByRole("region", { name: "Order at the line" });
  const chart = page.getByRole("figure").filter({ hasText: "Lap chart" }).first();
  await expect(tower).toBeVisible();
  await expect(chart).toBeVisible();
  const [towerBox, chartBox] = await Promise.all([tower.boundingBox(), chart.boundingBox()]);
  expect(Math.abs(towerBox!.height - chartBox!.height)).toBeLessThan(2);
});
