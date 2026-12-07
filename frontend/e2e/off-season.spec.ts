import { expect, test, type Page } from "@playwright/test";

import { OVERVIEW_SEGMENTS_2026 } from "../test/fixtures";
import { CHAMPIONS } from "../test/fixtures/champions";
import { SEASON_AWARDS } from "../test/fixtures/seasonReview";
import { OFF_SEASON_PUBLISHED, OFF_SEASON_UNPUBLISHED, SEASON_MODE } from "../test/fixtures/seasonStatus";

import { E2E_API_ORIGIN, fulfillJson, mockBackend } from "./support/mockBackend";

import type { SeasonStatus } from "../app/lib/server/seasonStatus";

const SERVER_ERROR = 500;
const WEEKEND_PANEL = { level: 2, name: "Weather, session by session" } as const;

/** Serves the status, the finished season, its awards and the weekend segments. */
async function serve(page: Page, status: SeasonStatus | "failing"): Promise<void> {
  await mockBackend(page);
  await page.route(`${E2E_API_ORIGIN}/api/race-control/season-status`, (route) =>
    status === "failing" ? fulfillJson(route, {}, SERVER_ERROR) : fulfillJson(route, status),
  );
  await page.route(`${E2E_API_ORIGIN}/api/champions/2026`, (route) =>
    fulfillJson(route, { ...CHAMPIONS.season2026, rounds_completed: CHAMPIONS.season2026.round_count }),
  );
  await page.route(`${E2E_API_ORIGIN}/api/champions/2026/awards`, (route) => fulfillJson(route, SEASON_AWARDS));
  for (const [segment, body] of Object.entries(OVERVIEW_SEGMENTS_2026)) {
    await page.route(`${E2E_API_ORIGIN}/api/race-control/overview/*/${segment}`, (route) => fulfillJson(route, body));
  }
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("off-season, next calendar unpublished: the finished season and the sources checked, no weekend", async ({
  page,
}) => {
  await serve(page, OFF_SEASON_UNPUBLISHED);
  await page.goto("/race-control");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("2026 World Champion");
  await expect(page.getByRole("heading", { level: 2, name: "2027 · not published yet" })).toBeVisible();
  await expect(page.getByText("No source we use has the 2027 calendar yet (f1db and Jolpica).")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "2026 in review" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Final standings" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Drivers' championship points" })).toBeVisible();
  await expect(page.getByRole("heading", WEEKEND_PANEL)).toHaveCount(0);
});

test("off-season, next calendar published: a countdown to round 1 and the calendar with its tags", async ({ page }) => {
  await serve(page, OFF_SEASON_PUBLISHED);
  await page.goto("/race-control");

  await expect(page.getByRole("heading", { level: 2, name: "24 rounds · 6 sprint weekends" })).toBeVisible();
  await expect(page.getByRole("timer", { name: "Time to 2027 pre-season testing" })).toBeVisible();
  const calendar = page.getByRole("list", { name: "2027 calendar" });
  await expect(calendar.getByRole("listitem")).toHaveCount(24);
  await expect(calendar.getByText("Not in 2026")).toHaveCount(2);
  await expect(page.getByText("Pre-Season Testing · Sakhir")).toBeVisible();
  await expect(page.getByText("Calendar: OpenF1")).toBeVisible();
});

test("every part of the review leads to the season review page", async ({ page }) => {
  await serve(page, OFF_SEASON_UNPUBLISHED);
  await page.goto("/race-control");

  await expect(page.getByRole("link", { name: "See the 2026 season review →" })).toHaveAttribute(
    "href",
    "/race-control/champions/2026",
  );
  await expect(page.getByRole("link", { name: "Drivers · top 10 →" })).toHaveAttribute(
    "href",
    "/race-control/standings",
  );

  const tile = page.getByRole("link", { name: /^Most wins: Kimi Antonelli, 2 wins\. Open the 2026 season review$/ });
  await tile.click();
  await expect(page).toHaveURL(/\/race-control\/champions\/2026#season-awards$/);
  await expect(page.getByRole("heading", { level: 2, name: "Season awards" })).toBeVisible();
});

test("in season mode today's Command Center is unchanged", async ({ page }) => {
  await serve(page, SEASON_MODE);
  await page.goto("/race-control");

  await expect(page.getByRole("heading", { level: 1 })).toContainText(OVERVIEW_SEGMENTS_2026.shell.race?.name ?? "");
  await expect(page.getByRole("heading", WEEKEND_PANEL)).toBeVisible();
  await expect(page.getByRole("heading", { name: /in review$/ })).toHaveCount(0);
});

test("a failed status falls back to today's Command Center", async ({ page }) => {
  await serve(page, "failing");
  await page.goto("/race-control");

  await expect(page.getByRole("heading", { level: 1 })).toContainText(OVERVIEW_SEGMENTS_2026.shell.race?.name ?? "");
  await expect(page.getByRole("heading", WEEKEND_PANEL)).toBeVisible();
});
