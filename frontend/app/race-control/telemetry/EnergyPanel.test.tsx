import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EnergyPanel } from "./EnergyPanel";

import type { Run, Straight } from "./energyModel";

const CODES = { a: "ANT", b: "VER" };
const COLOURS = { a: "#27F4D2", b: "#3671C6" };
const run = (top: number, loss: number, fadeM: number): Run => ({
  start: 0,
  end: 400,
  topAt: 400 - fadeM,
  top,
  exit: top - loss,
  loss,
  fadeM,
});

describe("EnergyPanel", () => {
  it("lists each straight with both cars' top speed and loss, a dash where a car did not fade", () => {
    const found: Straight[] = [
      { name: "into T1", start: 0, a: run(330, 23, 399), b: run(320, 0, 0) },
      { name: "from 4000 m", start: 4000, a: null, b: run(315, 21, 100) },
    ];
    render(<EnergyPanel found={found} codes={CODES} colours={COLOURS} />);
    expect(
      screen.getByRole("heading", { level: 2, name: "ANT faded at full throttle over 399 m, VER over 100 m" }),
    ).toBeInTheDocument();
    const rows = screen.getAllByRole("row");
    expect(within(rows[1]).getByRole("rowheader", { name: "into T1" })).toBeInTheDocument();
    expect(within(rows[1]).getByText("−23 km/h")).toBeInTheDocument();
    expect(within(rows[1]).getByText("320 km/h")).toBeInTheDocument();
    expect(within(rows[1]).getAllByText("—")).toHaveLength(1);
    expect(within(rows[2]).getAllByText("—")).toHaveLength(2);
    expect(screen.getByText(/F1 publishes no energy data/)).toBeInTheDocument();
  });

  it("hides the two top columns below sm and keeps them from sm up", () => {
    const found: Straight[] = [{ name: "into T1", start: 0, a: run(330, 23, 399), b: run(320, 12, 80) }];
    render(<EnergyPanel found={found} codes={CODES} colours={COLOURS} />);
    const tops = [screen.getByRole("columnheader", { name: "ANT top" }), screen.getByText("330 km/h")];
    for (const cell of tops) expect(cell).toHaveClass("hidden", "sm:table-cell");
    expect(screen.getByRole("columnheader", { name: "ANT loss" })).not.toHaveClass("hidden");
    expect(screen.getByRole("columnheader", { name: "VER loss" })).not.toHaveClass("hidden");
  });

  it("states that neither car faded, with no table", () => {
    render(<EnergyPanel found={[]} codes={CODES} colours={COLOURS} />);
    expect(screen.getByRole("heading", { level: 2, name: "Neither car faded at full throttle" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
