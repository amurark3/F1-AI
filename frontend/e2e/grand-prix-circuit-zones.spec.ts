import { expect, test } from "@playwright/test";

import { SEASON_2026 } from "../test/fixtures";

import { E2E_API_ORIGIN, fulfillJson, mockBackend } from "./support/mockBackend";

test.beforeEach(async ({ page }) => {
  await mockBackend(page);
  await page.route(`${E2E_API_ORIGIN}/api/schedule/*`, (route) => fulfillJson(route, SEASON_2026.schedule));
  await page.route(`${E2E_API_ORIGIN}/api/champions/*`, (route) => fulfillJson(route, SEASON_2026.winners));
});

test("the Weekend hero shows the nominated Pirelli compounds on the C1 to C6 scale", async ({ page }) => {
  await page.goto("/race-control/grand-prix?round=19&tab=weekend");

  const scale = page.getByRole("img", { name: /Pirelli range C1 to C6/ });
  await expect(scale).toBeVisible();
  for (const [c, compound] of [
    ["C2", "Hard"],
    ["C3", "Medium"],
    ["C4", "Soft"],
  ]) {
    await expect(scale.getByText(c, { exact: true })).toBeVisible();
    await expect(scale.getByText(compound, { exact: true })).toBeVisible();
  }
  await expect(page.getByText("FIA doc 13 · Pirelli Preview V2")).toBeVisible();
});

test("the map opens on the circuit and switches to the overtaking zones and the timing sectors", async ({ page }) => {
  await page.goto("/race-control/grand-prix?round=19&tab=weekend");

  await expect(page.getByRole("radio", { name: "Circuit" })).toBeChecked();
  await expect(page.getByText("17 corners · 4.304 km lap")).toBeVisible();
  await page.getByRole("radio", { name: "Overtaking" }).click();
  await expect(page.getByText("2 straight-mode zones · overtake detection after T16")).toBeVisible();
  await expect(page.getByRole("img", { name: /straight-mode zones/ }).getByText("A1")).toBeVisible();
  await expect(page.getByRole("table")).toContainText("60m after T17");

  await page.getByRole("radio", { name: "Sectors" }).click();
  await expect(page.getByText("3 sectors · 4.304 km lap")).toBeVisible();
  await expect(page.getByRole("list", { name: "Map key" })).toContainText("S2 1.500 km");
  await expect(page.getByRole("img", { name: /3 sectors/ }).getByText("Control line")).toBeVisible();

  await page.getByRole("radio", { name: "Overtaking" }).click();
  await expect(page.getByText("2 straight-mode zones · overtake detection after T16")).toBeVisible();
});

test("overtaking and sectors stay locked, saying why, until the FIA circuit map is read", async ({ page }) => {
  await page.route(`${E2E_API_ORIGIN}/api/race-control/circuit-notes/*/*`, (route) =>
    fulfillJson(route, { year: 2026, round: 19, tyres: null, tyres_unread: null, layout: null, layout_unread: null }),
  );
  await page.goto("/race-control/grand-prix?round=19&tab=weekend");

  const sectors = page.getByRole("radio", { name: "Sectors" });
  await expect(sectors).toHaveAttribute("aria-disabled", "true");
  await sectors.hover();
  await expect(page.getByRole("tooltip").filter({ visible: true })).toHaveText(
    "Unlocks when the FIA publishes this round's circuit map.",
  );
  await sectors.click({ force: true });
  await expect(page.getByRole("radio", { name: "Circuit" })).toBeChecked();
});
