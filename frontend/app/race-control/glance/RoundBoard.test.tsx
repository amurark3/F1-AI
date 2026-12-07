import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DIRECTORY_2026, OVERVIEW_SEGMENTS_2026, RACE_RESULTS_2026 } from "@/test/fixtures";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { LastRaceBoard, RoundBoard } from "./RoundBoard";

import type { OverviewPredictions, OverviewShell } from "../components/CommandCenterPanels";

const RACE = (OVERVIEW_SEGMENTS_2026.shell as unknown as OverviewShell).race!;
const PODIUM = (OVERVIEW_SEGMENTS_2026.predictions as OverviewPredictions).predicted_podium!;
const MEXICO = RACE_RESULTS_2026.mexicoCity;

function serve(results = MEXICO) {
  const asked = vi.fn();
  server.use(
    http.get(apiUrl("/api/profiles/:year/directory"), () => HttpResponse.json(DIRECTORY_2026)),
    http.get(apiUrl("/api/race-control/results/2026/:round"), ({ params }) => {
      asked(params.round);
      return HttpResponse.json(results);
    }),
  );
  return asked;
}

const link = (name: RegExp) => screen.getByRole("link", { name });

describe("RoundBoard", () => {
  beforeEach(() => {
    // The Thursday before São Paulo: nothing has run yet.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-05T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("opens this round in the hub, tab by tab, with the unfilled tabs locked", () => {
    serve();
    renderWithProviders(<RoundBoard race={RACE} podium={PODIUM} />);

    expect(link(/São Paulo Grand Prix/)).toHaveAttribute("href", "/race-control/grand-prix?round=20");
    expect(link(/^Weekend Circuit/)).toHaveAttribute("href", "/race-control/grand-prix?round=20&tab=weekend");
    expect(link(/^Predictions The model/)).toHaveAttribute("href", "/race-control/grand-prix?round=20&tab=predictions");
    expect(screen.queryByRole("link", { name: /Grid/ })).toBeNull();
    expect(screen.getByText("Grid").parentElement).toHaveTextContent(/After qualifying · \w{3}/);
    expect(screen.queryByRole("link", { name: /Race debrief/ })).toBeNull();
  });

  it("reads the prediction's winner and the rest of its podium", () => {
    serve();
    renderWithProviders(<RoundBoard race={RACE} podium={PODIUM} />);
    const tile = link(/Predicted order/);
    expect(tile).toHaveAttribute("href", "/race-control/grand-prix?round=20&tab=predictions&view=order#predictions");
    expect(tile).toHaveTextContent(/to win, then .+ and /);
  });

  it("names the predicted winner alone when the podium has one pick", () => {
    serve();
    renderWithProviders(<RoundBoard race={RACE} podium={[PODIUM[0]]} />);
    expect(link(/Predicted order/)).not.toHaveTextContent("then");
  });

  it("without a race, links each screen and says what it holds", () => {
    serve();
    renderWithProviders(<RoundBoard race={null} podium={undefined} />);

    expect(link(/Grand Prix/)).toHaveAttribute("href", "/race-control/grand-prix");
    expect(link(/Predicted order/)).toHaveAttribute(
      "href",
      "/race-control/grand-prix?tab=predictions&view=order#predictions",
    );
    expect(link(/Predicted order/)).toHaveTextContent("The race model's running order for this round");
  });
});

describe("LastRaceBoard", () => {
  it("points the debrief and rewind at the last race run, with its podium", async () => {
    const asked = serve();
    renderWithProviders(<LastRaceBoard year={2026} race={RACE} />);

    const debrief = link(/Race debrief/);
    expect(debrief).toHaveAttribute("href", "/race-control/debriefs?round=19");
    expect(within(debrief).getByText("Races · Debrief · R19")).toBeInTheDocument();
    await within(debrief).findByText(/third/);
    expect(debrief).toHaveTextContent(/won by 0\.799 s from .+, .+ third$/);
    expect(link(/Race rewind/)).toHaveAttribute("href", "/race-control/rewind?round=19");
    expect(asked).toHaveBeenCalledWith("19");
  });

  it("marks a classification the FIA has not made final as provisional", async () => {
    serve({ ...MEXICO, race: { ...MEXICO.race!, final: false } });
    renderWithProviders(<LastRaceBoard year={2026} race={RACE} />);
    expect(await screen.findByText(/· provisional/)).toBeInTheDocument();
  });

  it("names the winner alone when nobody else was classified", async () => {
    const winnerOnly = MEXICO.race!.classification.filter((row) => row.position === 1);
    serve({ ...MEXICO, race: { ...MEXICO.race!, classification: winnerOnly } });
    renderWithProviders(<LastRaceBoard year={2026} race={RACE} />);
    const debrief = link(/Race debrief/);
    // DriverName can show the full name until the canonical names arrive; wait for the settled surname.
    await waitFor(() => expect(debrief).toHaveTextContent(/→\S+ won$/));
  });

  it("without a race run yet, opens the latest debrief and rewind and asks for nothing", () => {
    const asked = serve();
    renderWithProviders(<LastRaceBoard year={2026} race={null} />);
    expect(link(/Race debrief/)).toHaveAttribute("href", "/race-control/debriefs");
    expect(link(/Race debrief/)).toHaveTextContent("What happened in the race, and why");
    expect(link(/Race rewind/)).toHaveAttribute("href", "/race-control/rewind");
    expect(screen.getByText("Races · Debrief")).toBeInTheDocument();
    expect(asked).not.toHaveBeenCalled();
  });
});
