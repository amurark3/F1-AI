import { act, screen } from "@testing-library/react";
import { delay, http, HttpResponse, type JsonBodyType } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useLiveTiming } from "@/app/hooks/useLiveTiming";
import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import type { SeasonStatus } from "@/app/lib/server/seasonStatus";
import {
  CHAMPION_STATS,
  DIRECTORY_2026,
  OVERVIEW_SEGMENTS_2026,
  POWER_UNITS_2026,
  PREDICTION_REVIEW_R19,
  RACE_RESULTS_2026,
  TEAMS_2026,
} from "@/test/fixtures";
import { CHAMPIONS } from "@/test/fixtures/champions";
import { DEBRIEF_PACE_R19, DEBRIEF_R19 } from "@/test/fixtures/debrief";
import { SEASON_AWARDS } from "@/test/fixtures/seasonReview";
import { OFF_SEASON_PUBLISHED, OFF_SEASON_UNPUBLISHED, SEASON_MODE } from "@/test/fixtures/seasonStatus";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { CommandCenterView, type OverviewSeeds } from "./CommandCenterView";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));
vi.mock("@/app/hooks/useLiveTiming", () => ({ useLiveTiming: vi.fn() }));

const SEGMENTS = ["shell", "strategy", "predictions", "weather", "circuit"] as const;

type Bodies = Partial<Record<(typeof SEGMENTS)[number], JsonBodyType>>;

/**
 * The server's seeds from the captured segments, any of them replaced. The cast stands in for a
 * fixture whose race lacks the fields the view never reads (`is_sprint`).
 */
function seedOf(bodies: Bodies = {}, status: SeasonStatus | null = SEASON_MODE): OverviewSeeds {
  const resolved = { ...OVERVIEW_SEGMENTS_2026, ...bodies };
  return {
    ...Object.fromEntries(SEGMENTS.map((name) => [name, Promise.resolve(resolved[name])])),
    status: Promise.resolve(status),
  } as unknown as OverviewSeeds;
}

/** Renders the view inside `act`, so the seed promises settle and the slots fill. */
async function renderView(seeds: OverviewSeeds) {
  let rendered: ReturnType<typeof renderWithProviders> | undefined;
  await act(() => {
    rendered = renderWithProviders(<CommandCenterView year={2026} seeds={seeds} />);
    return Promise.resolve();
  });
  return rendered!;
}

/** Serves the five segments, each overridable by a body. */
function serve(bodies: Bodies = {}) {
  server.use(
    http.get(apiUrl("/api/race-control/season-status"), () => HttpResponse.json(SEASON_MODE)),
    http.get(apiUrl("/api/profiles/:year/directory"), () => HttpResponse.json(DIRECTORY_2026)),
    // The glance boards: the last race, the power units and the champions.
    http.get(apiUrl("/api/race-control/results/2026/:round"), () => HttpResponse.json(RACE_RESULTS_2026.mexicoCity)),
    // The cards: win chances (none, as no calibration ships) and the last race's pace.
    http.get(apiUrl("/api/predictions/2026/:round/snapshot"), () =>
      HttpResponse.json({ ...PREDICTION_REVIEW_R19, predictions: [] }),
    ),
    http.get(apiUrl("/api/race-control/debrief/2026/:round/pace"), () => HttpResponse.json(DEBRIEF_PACE_R19)),
    http.get(apiUrl("/api/race-control/debrief/2026/:round"), () => HttpResponse.json(DEBRIEF_R19.summary)),
    http.get(apiUrl("/api/race-control/power-units/2026"), () => HttpResponse.json(POWER_UNITS_2026)),
    http.get(apiUrl("/api/race-control/teams/2026"), () => HttpResponse.json(TEAMS_2026)),
    http.get(apiUrl("/api/champions/latest"), () => HttpResponse.json(CHAMPIONS.latest)),
    http.get(apiUrl("/api/champions/stats"), () => HttpResponse.json(CHAMPION_STATS)),
    ...SEGMENTS.map((segment) =>
      http.get(apiUrl(`/api/race-control/overview/2026/${segment}`), () =>
        HttpResponse.json(segment in bodies ? bodies[segment] : OVERVIEW_SEGMENTS_2026[segment]),
      ),
    ),
  );
}

const FAILED_SEED = seedOf({ shell: null, strategy: null, predictions: null, weather: null, circuit: null });

/** A seed the server never delivers. */
const NEVER = (): void => undefined;

describe("CommandCenterView", () => {
  beforeEach(() => {
    vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
    vi.mocked(useLiveTiming).mockReturnValue({ positions: [], sessionStatus: null, isConnected: false });
    serve();
  });

  it("lays the weekend out under one h1: hero, four tiles, then every panel on its own heading", async () => {
    await renderView(seedOf());

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(OVERVIEW_SEGMENTS_2026.shell.race?.name ?? "");
    expect(screen.getByText(/^Command Center · Round/)).toBeInTheDocument();
    for (const name of ["Race-day rain", "Pit lane time", "Title gap", "Pole → win here"]) {
      expect(screen.getByRole("group", { name })).toBeInTheDocument();
    }
    for (const name of [
      "Weather, session by session",
      "What's at stake",
      "Projected podium",
      "History",
      "Weekend risks",
    ]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: OVERVIEW_SEGMENTS_2026.strategy.strategy_context?.primary_call.title,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Sources & assumptions")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Running order" })).not.toBeInTheDocument();
    expect(useLiveTiming).toHaveBeenCalledWith(0, 0);
  });

  it("opens every screen from here: the hub, the glance boards and each panel's foot", async () => {
    await renderView(seedOf());
    const link = (name: string | RegExp) => screen.getByRole("link", { name });

    expect(link("Open the Grand Prix")).toHaveAttribute("href", "/race-control/grand-prix?round=20");
    expect(link("Corners & zones →")).toHaveAttribute("href", "/race-control/grand-prix?round=20&tab=weekend");
    expect(link("Standings →")).toHaveAttribute("href", "/race-control/standings");
    for (const name of ["This round", "Last race", "The season", "Record book", "Weekend detail"]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
    expect(link("Session schedule →")).toHaveAttribute("href", "/race-control/grand-prix?round=20&tab=sessions");
    expect(link("Full standings →")).toHaveAttribute("href", "/race-control/standings");
    expect(link("Full predicted order →")).toHaveAttribute(
      "href",
      "/race-control/grand-prix?round=20&tab=predictions&view=order#predictions",
    );
    expect(link("Circuit profile →")).toHaveAttribute("href", "/race-control/grand-prix?round=20&tab=weekend");
    expect(link("Tyre degradation in Telemetry →")).toHaveAttribute("href", "/race-control/telemetry");
    expect(link("Ask the AI Engineer →")).toHaveAttribute("href", "/race-control/engineer");
    expect(link(/Ask the engineer/)).toHaveTextContent(`Ask about the ${OVERVIEW_SEGMENTS_2026.shell.race?.name}`);
  });

  it("adds the pace card to Last race, and hides the chances card while no win chance exists", async () => {
    await renderView(seedOf());

    expect(await screen.findByRole("link", { name: /Fastest race car: / })).toHaveAttribute(
      "href",
      "/race-control/debriefs?round=19&year=2026#race-pace",
    );
    expect(screen.queryByRole("link", { name: /to win$/ })).not.toBeInTheDocument();
  });

  it("sends a panel's link to the hub's own pick while there is no race", async () => {
    serve({ shell: {} });
    await renderView(seedOf({ shell: {} }));
    expect(screen.getByRole("link", { name: "Session schedule →" })).toHaveAttribute(
      "href",
      "/race-control/grand-prix",
    );
    expect(screen.getByRole("link", { name: "Circuit profile →" })).toHaveAttribute("href", "/race-control/grand-prix");
    expect(screen.getByRole("link", { name: /Ask the engineer/ })).toHaveTextContent("Ask about this weekend");
  });

  it("reads each panel's empty branches when the segments carry nothing", async () => {
    const bodies: Bodies = {
      shell: { ...OVERVIEW_SEGMENTS_2026.shell, season: undefined },
      strategy: {},
      predictions: {},
      weather: {},
      circuit: {},
    };
    serve(bodies);
    await renderView(seedOf(bodies));

    expect(screen.getByText(/^Command Center · Round \d+ ·/)).not.toHaveTextContent("/");
    expect(screen.getByText("The baseline plan has not arrived yet.")).toBeInTheDocument();
    expect(screen.getByText("The podium appears once the race model has inputs for this weekend.")).toBeInTheDocument();
    expect(screen.getByText("No risks graded for this weekend.")).toBeInTheDocument();
    expect(screen.getByText("Forecast feed offline")).toBeInTheDocument();
  });

  it("shows the plain hero while the shell has no race", async () => {
    serve({ shell: {} });
    await renderView(seedOf({ shell: {} }));

    expect(screen.getByRole("heading", { level: 1, name: "Command Center" })).toBeInTheDocument();
    expect(screen.getByText("The next race weekend appears here once the calendar is published.")).toBeInTheDocument();
  });

  it("gives the reason when the shell failed and there is no race to show", async () => {
    serve({ shell: { error: "Calendar offline" } });
    await renderView(FAILED_SEED);

    expect((await screen.findAllByText("Calendar offline")).length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { level: 1, name: "Command Center" })).toBeInTheDocument();
  });

  it("holds the hero as a skeleton while the shell loads", async () => {
    server.use(
      http.get(apiUrl("/api/race-control/overview/2026/shell"), async () => {
        await delay("infinite");
        return HttpResponse.json({});
      }),
    );
    const { container } = await renderView(FAILED_SEED);

    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(container.querySelector(".h-\\[460px\\]")).toBeInTheDocument();
  });

  it("fills each slot from its own segment: a circuit that never arrives holds only its slot", async () => {
    const { container } = await renderView({ ...seedOf(), circuit: new Promise(NEVER) });
    NEVER();

    expect(await screen.findByRole("heading", { level: 2, name: "Projected podium" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "History" })).not.toBeInTheDocument();
    expect(container.querySelector(".h-\\[420px\\]")).toBeInTheDocument();
  });

  describe("by season status", () => {
    const WEEKEND_PANEL = { level: 2, name: "Weather, session by session" } as const;

    /** The three sections the off-season view asks for, whatever the season. */
    function serveSeasonReview(status: SeasonStatus) {
      server.use(
        http.get(apiUrl("/api/race-control/season-status"), () => HttpResponse.json(status)),
        http.get(apiUrl("/api/champions/:year/awards"), () => HttpResponse.json(SEASON_AWARDS)),
        http.get(apiUrl("/api/champions/:year"), () => HttpResponse.json(CHAMPIONS.season2026)),
        http.get(apiUrl("/api/race-control/teams/:year"), () => HttpResponse.json(TEAMS_2026)),
        http.get(apiUrl("/api/race-control/power-units/:year"), () => HttpResponse.json(POWER_UNITS_2026)),
        http.get(apiUrl("/api/race-control/overview/:year/shell"), () =>
          HttpResponse.json(OVERVIEW_SEGMENTS_2026.shell),
        ),
      );
    }

    it("keeps today's cards in season mode: the win chances and the last race's pace", async () => {
      server.use(
        http.get(apiUrl("/api/predictions/2026/:round/snapshot"), () =>
          HttpResponse.json({
            ...PREDICTION_REVIEW_R19,
            predictions: PREDICTION_REVIEW_R19.predictions.map((row, index) => ({ ...row, win_pct: 40 - index })),
          }),
        ),
      );
      await renderView(seedOf());

      expect(await screen.findByText(/chance to win/)).toBeInTheDocument();
      expect(await screen.findByRole("link", { name: /Fastest race car: / })).toBeInTheDocument();
      expect(screen.getByRole("heading", WEEKEND_PANEL)).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: /in review$/ })).not.toBeInTheDocument();
    });

    it("falls back to today's view when the status failed", async () => {
      server.use(http.get(apiUrl("/api/race-control/season-status"), () => new HttpResponse(null, { status: 500 })));
      await renderView(seedOf({}, null));

      expect(await screen.findByRole("heading", WEEKEND_PANEL)).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        OVERVIEW_SEGMENTS_2026.shell.race?.name ?? "",
      );
    });

    it("shows only the hero skeleton until the status arrives, never a weekend panel", async () => {
      server.use(
        http.get(apiUrl("/api/race-control/season-status"), async () => {
          await delay("infinite");
          return HttpResponse.json(SEASON_MODE);
        }),
      );
      const { container } = await renderView(seedOf({}, null));

      expect(container.querySelector(".h-\\[460px\\]")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", WEEKEND_PANEL)).not.toBeInTheDocument();
      expect(screen.queryByRole("group", { name: "Race-day rain" })).not.toBeInTheDocument();
    });

    it("replaces the weekend with the off-season view, keeping the season and record boards", async () => {
      serveSeasonReview(OFF_SEASON_UNPUBLISHED);
      await renderView(seedOf({}, OFF_SEASON_UNPUBLISHED));

      expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Kimi Antonelli, 2026 World Champion");
      expect(screen.getByRole("heading", { level: 2, name: "2027 · not published yet" })).toBeInTheDocument();
      expect(await screen.findByRole("heading", { level: 2, name: "2026 in review" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: "Final standings" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: "The season" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: "Record book" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", WEEKEND_PANEL)).not.toBeInTheDocument();
      expect(screen.queryByRole("group", { name: "Race-day rain" })).not.toBeInTheDocument();
      expect(useLiveTiming).toHaveBeenCalledTimes(0);
    });

    it("reads the boards from the season of record when the clock has moved on", async () => {
      const status = { ...OFF_SEASON_PUBLISHED, season: 2025 };
      serveSeasonReview(status);
      await renderView(seedOf({}, status));

      expect(await screen.findByRole("heading", { level: 2, name: "2025 in review" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: "The season" })).toBeInTheDocument();
      expect(screen.getByRole("list", { name: "2027 calendar" })).toBeInTheDocument();
    });
  });
});
