import { expect, test } from "@playwright/test";

import { SEASON_2026 } from "../test/fixtures";

import { E2E_API_ORIGIN, fulfillJson, mockBackend } from "./support/mockBackend";
import { mockTelemetry } from "./support/mockTelemetry";

test.beforeEach(async ({ page }) => {
  await mockBackend(page);
  await mockTelemetry(page);
  await page.route(`${E2E_API_ORIGIN}/api/schedule/*`, (route) => fulfillJson(route, SEASON_2026.schedule));
});

test("switching Q1 to Q3 redraws the speed map with that part's fastest lap", async ({ page }) => {
  await page.goto("/race-control/telemetry?tab=map&year=2026&round=19&session=Q&segment=1");

  const title = page.getByRole("heading", { level: 2 }).first();
  await expect(page.getByRole("radio", { name: "Q1", checked: true })).toBeVisible();
  await expect(title).toContainText("Q1 · fastest valid lap");
  await expect(title).toContainText("1:17.341");
  // Options in a closed <select> are never "visible"; the lap being listed under its part is what matters.
  const laps = page.getByRole("combobox", { name: "Lap" });
  await expect(laps.locator("option", { hasText: "Lap 6 · 1:17.341" })).toBeAttached();

  await page.getByRole("radio", { name: "Q3" }).click();

  await expect(page).toHaveURL(/segment=3/);
  await expect(title).toContainText("Q3 · fastest valid lap");
  await expect(title).toContainText("1:16.514");
  await expect(laps.locator("option", { hasText: "Lap 19 · 1:16.514" })).toBeAttached();
});

test("opens on the last part the driver reached", async ({ page }) => {
  await page.goto("/race-control/telemetry?tab=map&year=2026&round=19&session=Q&a=HUL");

  await expect(page.getByRole("radio", { name: "Q2", checked: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Driver" })).toHaveValue("HUL");
});

test("the head-to-head names where each car slowed at full throttle, with lanes under the speed trace", async ({
  page,
}) => {
  await page.goto("/race-control/telemetry?tab=head-to-head&year=2026&round=19&session=Q&segment=3");

  const title = page.getByRole("heading", { level: 2, name: /faded at full throttle over/ });
  await expect(title).toContainText("HAM faded at full throttle over");
  await expect(page.getByRole("rowheader", { name: "into T1" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "HAM loss" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Full-throttle speed loss" })).toBeVisible();
  await expect(page.getByText(/F1 publishes no energy data/)).toBeVisible();
  // Rows follow the lap by where each straight starts; the start/finish straight begins last and leads into T1.
  const names = await page.getByRole("rowheader").allTextContents();
  expect(names).toEqual(["into T2", "into T3", "into T4", "into T5", "into T1"]);
});

test("on a phone the energy table drops the top columns and fits without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/race-control/telemetry?tab=head-to-head&year=2026&round=19&session=Q&segment=3");

  await expect(page.getByRole("columnheader", { name: "HAM loss" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "RUS loss" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "HAM top" })).toBeHidden();
  const fits = await page.getByRole("table").evaluate((table) => {
    const box = table.parentElement!;
    return box.scrollWidth <= box.clientWidth;
  });
  expect(fits).toBe(true);
});

test("the ghost replay starts paused, plays, pauses, and the scrubber moves the dots", async ({ page }) => {
  await page.goto("/race-control/telemetry?tab=head-to-head&year=2026&round=19&session=Q&segment=3");

  const scrubber = page.getByRole("slider", { name: "Replay position" });
  const dot = page.getByTestId("ghost-HAM");
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await expect(scrubber).toHaveValue("0");
  const start = await dot.getAttribute("transform");

  await page.getByRole("button", { name: "Play" }).click();
  await expect.poll(async () => Number(await scrubber.inputValue())).toBeGreaterThan(0.3);
  await page.getByRole("button", { name: "Pause" }).click();
  const held = await scrubber.inputValue();
  await page.waitForTimeout(400);
  await expect(scrubber).toHaveValue(held);
  await expect(dot).not.toHaveAttribute("transform", start ?? "");

  await scrubber.fill("40");
  const jumped = await dot.getAttribute("transform");
  await scrubber.fill("20");
  await expect(dot).not.toHaveAttribute("transform", jumped ?? "");
});
