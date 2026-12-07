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

test("the classification scrolls with its header pinned when the changes panel is short", async ({ page }) => {
  await mockBackend(page);
  await page.route(`${E2E_API_ORIGIN}/api/schedule/*`, (route) => fulfillJson(route, SEASON_2026.schedule));
  await page.route(`${E2E_API_ORIGIN}/api/champions/*`, (route) => fulfillJson(route, SEASON_2026.winners));
  await page.route(`${E2E_API_ORIGIN}/api/race-control/rewind/2026/19`, (route) => fulfillJson(route, REWIND_R19));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/race-control/rewind?round=19&lap=0");

  const region = page.getByRole("region", { name: "Flag to final classification" });
  await expect(region).toBeVisible();
  const measured = await region.evaluate((panel) => {
    const header = panel.querySelector("[data-classification-columns]")!;
    panel.scrollTo({ top: 175, behavior: "instant" });
    const top = header.getBoundingClientRect().top;
    panel.scrollTo({ top: 260, behavior: "instant" });
    return {
      height: panel.clientHeight,
      scroll: panel.scrollTop,
      headerMovement: Math.abs(header.getBoundingClientRect().top - top),
    };
  });
  expect(measured.height).toBeGreaterThan(200);
  expect(measured.height).toBeLessThan(300);
  expect(measured.scroll).toBeGreaterThan(0);
  expect(measured.headerMovement).toBeLessThan(2);
});
