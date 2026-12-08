import { render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { DIRECTORY_2026, GRIDS_2026, PREDICTION_REVIEW_R19 } from "@/test/fixtures";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { FinishStrip } from "./FinishStrip";
import { OrderTable, orderTitle } from "./OrderTable";

import type { DriverPrediction, PredictionPhase, PredictionsResponse } from "./predictionModel";

const ROWS = PREDICTION_REVIEW_R19.predictions;

function show(phase: PredictionPhase, predictions = ROWS, grid = GRIDS_2026.mexicoCityOfficial) {
  return renderWithProviders(
    <OrderTable
      predictions={predictions}
      driverLookup={{}}
      phase={phase}
      grid={grid}
      gridLoading={false}
      data={PREDICTION_REVIEW_R19}
    />,
  );
}

describe("OrderTable (Mexico City, the stored post-qualifying call)", () => {
  beforeEach(() => {
    server.use(http.get(apiUrl("/api/profiles/:year/directory"), () => HttpResponse.json(DIRECTORY_2026)));
  });

  it("has the four columns of the design and none of the removed ones", () => {
    show("post_qualifying");

    const head = screen.getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(head).toEqual(["P", "Driver", "Likely finish", "Win", "Podium", "Points", "DNF", "vs grid"]);
    for (const removed of ["Team", "Pts", "Agreement", "Win est.", "Podium est.", "Crash%", "DNF%"]) {
      expect(screen.queryByRole("columnheader", { name: removed })).not.toBeInTheDocument();
    }
  });

  it("titles the table from the order and counts the cars", () => {
    show("post_qualifying");

    expect(screen.getByRole("heading", { name: orderTitle(ROWS, {}) })).toBeVisible();
    expect(screen.getByText("Predicted order · 22 cars")).toBeInTheDocument();
    expect(screen.getByText("P1")).not.toHaveClass("text-rc-gold");
  });

  it("reads each car against the starting grid after qualifying, and the pit-lane starter as from pit lane", () => {
    show("post_qualifying");

    const lawson = screen.getByText("LAW").closest("tr")!;
    expect(within(lawson).getByText("from pit lane")).toBeInTheDocument();
    expect(lawson).not.toHaveTextContent(/P22/);
    expect(screen.getByText(/vs grid: official grid sheet/)).toBeInTheDocument();
  });

  it("hides vs grid before qualifying and says it joins later", () => {
    show("pre_qualifying");

    expect(screen.queryByRole("columnheader", { name: "vs grid" })).not.toBeInTheDocument();
    expect(screen.getByText(/vs grid joins after qualifying/)).toBeInTheDocument();
    expect(screen.getByText(/^Pre-qualifying projection/)).toBeInTheDocument();
  });

  it("marks a stand-in's seat as TBC with the reason on hover", () => {
    const rows = ROWS.map((row, index) =>
      index === 3 ? { ...row, seat_tbc: true, seat_tbc_reason: "Hirakawa raced in place of Ocon" } : row,
    );
    show("post_qualifying", rows);

    const tag = screen.getByText("Seat TBC");
    expect(tag.parentElement).toHaveAttribute("title", "Hirakawa raced in place of Ocon");
  });

  it("marks a stand-in's seat as TBC even with no reason given", () => {
    show("post_qualifying", [{ ...ROWS[0], seat_tbc: true }, ...ROWS.slice(1)]);

    expect(screen.getByText("Seat TBC").parentElement).not.toHaveAttribute("title");
  });

  it("titles a one-car order, and reads without sources when the payload names none", () => {
    expect(orderTitle([ROWS[0]], {})).toMatch(/is called to win$/);
    renderWithProviders(<OrderTable predictions={ROWS} driverLookup={{}} phase="pre_qualifying" gridLoading />);
    expect(
      screen.getByText(/^Pre-qualifying projection · Computed before probabilities existed\.$/),
    ).toBeInTheDocument();
  });
});

const CHANCES = [
  { win_pct: 27.4, podium_pct: 63.2, points_pct: 92.1, dnf_pct: 6.8, finish_p10: 1, finish_p50: 2, finish_p90: 6 },
  { win_pct: 34.2, podium_pct: 71, points_pct: 94, dnf_pct: 0.4, finish_p10: 1, finish_p50: 1, finish_p90: 4 },
  { win_pct: 0.6, podium_pct: 4, points_pct: 52, dnf_pct: 9, finish_p10: 6, finish_p50: 10, finish_p90: null },
];

function calibrated(): { rows: DriverPrediction[]; data: PredictionsResponse } {
  const rows = ROWS.map((row, index) => ({ ...row, ...CHANCES[Math.min(index, 2)] }));
  return {
    rows,
    data: {
      ...PREDICTION_REVIEW_R19,
      predictions: rows,
      probabilities: {
        simulations: 10000,
        calibrated_on_races: 135,
        method: "plackett-luce+isotonic",
        calibration_generated_at: "2026-12-01T00:00:00Z",
      },
    },
  };
}

describe("OrderTable chances", () => {
  beforeEach(() => {
    server.use(http.get(apiUrl("/api/profiles/:year/directory"), () => HttpResponse.json(DIRECTORY_2026)));
  });

  it("shows calibrated chances with the favourite in gold", () => {
    const { rows, data } = calibrated();
    renderWithProviders(
      <OrderTable predictions={rows} driverLookup={{}} phase="post_qualifying" gridLoading={false} data={data} />,
    );

    const [, first, second] = screen.getAllByRole("row");
    expect(
      within(first)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toContain("27%");
    expect(within(second).getByText("34%")).toHaveClass("text-rc-gold");
    expect(within(first).getByText("27%")).not.toHaveClass("text-rc-gold");
    expect(document.querySelectorAll(".text-rc-gold")).toHaveLength(1);
    expect(screen.getAllByText("<1%").length).toBeGreaterThan(0);
    expect(screen.getByText(/10,000 simulations/)).toBeInTheDocument();
    expect(screen.getByText(/135 past races/)).toBeInTheDocument();
    expect(screen.getByText(/middle 80% of simulated finishes/)).toBeInTheDocument();
  });

  it("hides podium, DNF and the strip on small screens", () => {
    const { rows, data } = calibrated();
    renderWithProviders(
      <OrderTable predictions={rows} driverLookup={{}} phase="pre_qualifying" gridLoading={false} data={data} />,
    );

    for (const name of ["Likely finish", "Podium", "DNF"]) {
      expect(screen.getByRole("columnheader", { name })).toHaveClass("max-sm:hidden");
    }
    for (const name of ["Win", "Points"]) {
      expect(screen.getByRole("columnheader", { name })).not.toHaveClass("max-sm:hidden");
    }
    expect(screen.getAllByRole("row")[1].querySelectorAll("td.max-sm\\:hidden")).toHaveLength(3);
  });

  it("computes the title from the top win chance", () => {
    const { rows } = calibrated();
    expect(orderTitle(rows, {})).toMatch(/ the favourite, but wins only 34% of simulations$/);
    const dominant = rows.map((row, index) => (index === 0 ? { ...row, win_pct: 61.5 } : row));
    expect(orderTitle(dominant, {})).toMatch(/ wins 62% of simulations$/);
    expect(orderTitle([{ ...rows[0], win_pct: 0.4 }], {})).toMatch(/wins only <1% of simulations$/);
  });

  it("renders an old snapshot with dashes and the note, not 0%", () => {
    show("pre_qualifying");

    const first = screen.getAllByRole("row")[1];
    expect(within(first).getAllByText("—")).toHaveLength(5);
    expect(first).not.toHaveTextContent("0%");
    expect(screen.getByText(/Computed before probabilities existed\./)).toBeInTheDocument();
  });

  it("says plainly when the model has no calibration yet, with dashes and no zeros", () => {
    const rows = ROWS.map((row) => ({
      ...row,
      win_pct: null,
      podium_pct: null,
      points_pct: null,
      dnf_pct: null,
      finish_p10: null,
      finish_p50: null,
      finish_p90: null,
    }));
    renderWithProviders(
      <OrderTable
        predictions={rows}
        driverLookup={{}}
        phase="pre_qualifying"
        gridLoading={false}
        data={{ ...PREDICTION_REVIEW_R19, predictions: rows, probabilities: null }}
      />,
    );

    expect(screen.getByText(/Probabilities unavailable: the model has no calibration yet\./)).toBeInTheDocument();
    expect(within(screen.getAllByRole("row")[1]).getAllByText("—")).toHaveLength(5);
    expect(screen.getByRole("heading", { name: orderTitle(rows, {}) })).toBeVisible();
  });
});

describe("FinishStrip", () => {
  it("names its range for screen readers", () => {
    render(<FinishStrip p10={4} p50={5} p90={9} cars={22} />);

    expect(screen.getByRole("img", { name: "likely P4 to P9, most likely P5" })).toBeInTheDocument();
    expect(screen.getByText("P4–P9")).toBeInTheDocument();
  });

  it("is a dash when the driver never finishes in the simulation", () => {
    render(<FinishStrip p10={null} p50={null} p90={null} cars={22} />);

    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
