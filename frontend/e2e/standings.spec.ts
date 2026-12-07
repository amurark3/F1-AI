import { expect, test } from "@playwright/test";

import { OVERVIEW_SEGMENTS_2026, STANDINGS_PROGRESSION_2026, TITLE_ODDS_2026, WHAT_IF_2026 } from "../test/fixtures";

import { E2E_API_ORIGIN, mockBackend } from "./support/mockBackend";

const CORS_HEADERS = { "access-control-allow-origin": "*" };

const mercedes = { id: "mercedes", name: "Mercedes" };
const CONSTRUCTOR_ODDS = {
  ...TITLE_ODDS_2026,
  kind: "constructors",
  decided: { round: 2, entrant: mercedes },
  rounds: [
    { round: 1, code: "AUS", decided: false, odds: [{ entrant: mercedes, pct: 88.4, points: 43 }] },
    { round: 2, code: "CHN", decided: true, odds: [{ entrant: mercedes, pct: 100, points: 90 }] },
  ],
};

test.beforeEach(async ({ page }) => {
  await mockBackend(page);
  await page.route(`${E2E_API_ORIGIN}/api/race-control/overview/*/shell`, (route) =>
    route.fulfill({ json: OVERVIEW_SEGMENTS_2026.shell, headers: CORS_HEADERS }),
  );
  await page.route(`${E2E_API_ORIGIN}/api/standings/*/title-odds*`, (route) =>
    route.fulfill({
      json:
        new URL(route.request().url()).searchParams.get("kind") === "constructors" ? CONSTRUCTOR_ODDS : TITLE_ODDS_2026,
      headers: CORS_HEADERS,
    }),
  );
  await page.route(`${E2E_API_ORIGIN}/api/standings/*/title-odds/what-if*`, (route) => {
    const params = new URL(route.request().url()).searchParams;
    const decided = params.get("after_round") === "19";
    const finish = params.get("finish") === "dnf" ? "DNF" : `P${params.get("finish")}`;
    const driver = WHAT_IF_2026.field.find((d) => d.id === params.get("driver")) ?? WHAT_IF_2026.field[0];
    return route.fulfill({
      json: decided
        ? {
            ...WHAT_IF_2026,
            available: false,
            reason: "Antonelli clinched the title in round 19.",
            fixed: null,
            at: null,
          }
        : { ...WHAT_IF_2026, fixed: { driver, finish } },
      headers: CORS_HEADERS,
    });
  });
  await page.route(`${E2E_API_ORIGIN}/api/race-control/standings/*/progression`, (route) =>
    route.fulfill({ json: STANDINGS_PROGRESSION_2026, headers: CORS_HEADERS }),
  );
});

test("the champion, the title race and both tables", async ({ page }) => {
  await page.goto("/race-control/standings");

  await expect(page.getByRole("heading", { level: 1, name: "Kimi Antonelli" })).toBeVisible();
  await expect(page.getByText("2026 World Champion", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Antonelli led from Suzuka and never gave it back" })).toBeVisible();
  await expect(page.getByText("Clinched · R19 Mexico City")).toBeVisible();
  await expect(page.getByRole("list", { name: "Drivers' championship points" }).getByRole("listitem")).toHaveCount(24);

  const badge = page.getByRole("button", { name: /after round 19 · confirmed · as of/i });
  await expect(badge).toBeVisible();
  await badge.hover();
  await expect(page.getByRole("tooltip")).toContainText("Base: f1db v2026.19.0, through round 19");
  // A backend that answers ready at once shows no restart lights: the status region stays empty.
  await expect(page.getByRole("status", { name: "Server status" })).toBeEmpty();
});

test("the switch moves the hero to the constructors", async ({ page }) => {
  await page.goto("/race-control/standings");
  await expect(page.getByRole("heading", { level: 1, name: "Kimi Antonelli" })).toBeVisible();

  await page.getByRole("radiogroup", { name: "Championship" }).getByRole("radio", { name: "Drivers" }).focus();
  await page.keyboard.press("ArrowRight");

  await expect(page.getByRole("heading", { level: 1, name: "Mercedes" })).toBeVisible();
  await expect(page.getByText("126 points clear of Ferrari after round 19.")).toBeVisible();
});

test("title odds: the chart, the round slider and the constructors switch", async ({ page }) => {
  await page.goto("/race-control/standings");

  const chart = page.getByRole("img", { name: /^Antonelli favourite from round \d+, decided in round 19$/ });
  await expect(chart).toBeVisible();
  await expect(page.getByText("After round 19 · MEX", { exact: true })).toBeVisible();
  await expect(page.getByText("100 %", { exact: true })).toBeVisible();

  await page.getByRole("slider", { name: "Show the odds after round" }).fill("8");
  await expect(page.getByText("After round 9 · GBR", { exact: true })).toBeVisible();
  await expect(page.getByText("59.2 %")).toBeVisible();

  await chart.hover({ position: { x: 120, y: 120 } });
  await expect(page.getByText(/^After round \d+ · /).first()).not.toHaveText("After round 9 · GBR");

  const section = page.locator("section[aria-labelledby=title-odds]");
  await section
    .getByRole("radiogroup", { name: "Title odds for" })
    .getByRole("radio", { name: "Constructors" })
    .click();
  await expect(page.getByRole("img", { name: /^Mercedes favourite from round 1, decided in round 2$/ })).toBeVisible();
});

test("title odds: a long side panel scrolls beside the chart instead of stretching the row", async ({ page }) => {
  const crowd = Array.from({ length: 14 }, (_, i) => ({
    entrant: { id: `d${i}`, name: `Driver ${i}`, last_name: `Driver${i}`, code: `D${String(i).padStart(2, "0")}` },
    pct: 4 - i * 0.2,
    points: 10,
  }));
  await page.route(`${E2E_API_ORIGIN}/api/standings/*/title-odds*`, (route) =>
    route.fulfill({
      json: {
        ...TITLE_ODDS_2026,
        decided: null,
        rounds: TITLE_ODDS_2026.rounds.map((r) => ({ ...r, decided: false, odds: [...r.odds.slice(0, 3), ...crowd] })),
      },
      headers: CORS_HEADERS,
    }),
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/race-control/standings");

  const aside = page.getByRole("region", { name: "Chance of the title" });
  const chartColumn = page.locator("section[aria-labelledby=title-odds] figure").first();
  await expect(aside).toBeVisible();
  const [asideBox, chartBox, sliderBox] = await Promise.all([
    aside.boundingBox(),
    chartColumn.boundingBox(),
    page.getByRole("slider", { name: "Show the odds after round" }).boundingBox(),
  ]);
  expect(Math.abs(asideBox!.height - chartBox!.height)).toBeLessThan(2);
  expect(sliderBox!.y - (chartBox!.y + chartBox!.height)).toBeLessThan(40);
  expect(await aside.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
});

test("title odds: the backend's reason shows when there are none", async ({ page }) => {
  await page.route(`${E2E_API_ORIGIN}/api/standings/*/title-odds*`, (route) =>
    route.fulfill({
      json: {
        ...TITLE_ODDS_2026,
        available: false,
        reason: "Odds start after round 1",
        rounds: [],
        decided: null,
        model: null,
      },
      headers: CORS_HEADERS,
    }),
  );
  await page.goto("/race-control/standings");

  await expect(page.getByText("Odds start after round 1")).toBeVisible();
  await expect(page.getByRole("slider")).toHaveCount(0);
});

test("fits a phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/race-control/standings");
  await expect(page.getByRole("heading", { level: 1, name: "Kimi Antonelli" })).toBeVisible();

  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
});

for (const old of ["/race-control/teams", "/standings"]) {
  test(`${old} lands on the Standings page`, async ({ page }) => {
    await page.goto(old);

    await expect(page).toHaveURL(/\/race-control\/standings$/);
  });
}

test("an old team URL lands on that team page", async ({ page }) => {
  await page.goto("/race-control/teams/mercedes");

  await expect(page).toHaveURL(/\/race-control\/constructors\/mercedes$/);
});

test("title odds what-if: pick a driver and a finish, and see the decided state", async ({ page }) => {
  await page.goto("/race-control/standings");
  const slider = page.getByRole("slider", { name: "Show the odds after round" });

  await expect(page.getByText("Antonelli clinched the title in round 19.")).toBeVisible();

  await slider.fill("8");
  await expect(page.getByRole("heading", { name: "If Hamilton won round 10, the Belgian Grand Prix" })).toBeVisible();
  const table = page.getByRole("table", { name: /^If Hamilton won round 10/ });
  await expect(table.getByRole("row", { name: /Antonelli.*63\.5 %.*53\.4 %/ })).toBeVisible();

  await page.getByLabel("Driver", { exact: true }).selectOption("kimi-antonelli");
  await page.getByLabel("Finish", { exact: true }).selectOption("dnf");
  await expect(
    page.getByRole("heading", { name: "If Antonelli retired in round 10, the Belgian Grand Prix" }),
  ).toBeVisible();
  await expect(page.getByText(/What actually happened: Antonelli finished P4 in round 10/)).toBeVisible();

  await slider.fill("18");
  await expect(page.getByText("Antonelli clinched the title in round 19.")).toBeVisible();
});
