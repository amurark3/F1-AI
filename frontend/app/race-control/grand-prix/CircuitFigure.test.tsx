import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { MEXICO_CITY_2026 } from "@/test/fixtures";

import { CircuitFigure } from "./CircuitFigure";
import { CircuitZones } from "./CircuitZones";
import { TyreAllocation } from "./TyreAllocation";

import type { Anchor, CircuitLayout } from "./circuitNotes";
import type * as FramerMotion from "framer-motion";

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => true,
}));

const CIRCUIT = MEXICO_CITY_2026.circuit;
const FULL = MEXICO_CITY_2026.notes.full;
const LAYOUT = FULL.layout!;

const anchor = (corner: number | null, text: string): Anchor => ({ text, corner, offset_m: 10 });

describe("CircuitFigure", () => {
  it("is the plain outline, as before, without the FIA note", () => {
    render(<CircuitFigure circuit={CIRCUIT} name="Hermanos Rodriguez" layout={null} />);

    expect(screen.getByRole("img", { name: "Hermanos Rodriguez layout" })).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Map key" })).not.toBeInTheDocument();
    expect(screen.getByText(/^Layout · /)).not.toHaveTextContent("Zones");
  });

  it("says the map is unavailable when the circuit has none", () => {
    render(<CircuitFigure circuit={{ ...CIRCUIT, map: null }} name="x" layout={LAYOUT} />);

    expect(screen.getByText("Circuit map unavailable")).toBeInTheDocument();
  });

  it("opens on overtaking: titled from the data, one labelled pill per zone, a key", () => {
    render(<CircuitFigure circuit={CIRCUIT} name="Hermanos Rodriguez" layout={LAYOUT} />);

    expect(screen.getByText("2 straight-mode zones · overtake detection after T16")).toBeInTheDocument();
    const map = screen.getByRole("img", {
      name: "Hermanos Rodriguez layout: 2 straight-mode zones · overtake detection after T16",
    });
    expect(within(map).getByText("A1")).toBeInTheDocument();
    expect(within(map).getByText("A2")).toBeInTheDocument();
    expect(within(map).getByText("OT D · OT A")).toBeInTheDocument();
    const key = screen.getByRole("list", { name: "Map key" });
    expect(within(key).getByText("Overtake detection · ring")).toBeInTheDocument();
    expect(within(key).getByText("Overtake activation · diamond")).toBeInTheDocument();
    expect(screen.getByText(/Zones · FIA doc 7 · Circuit Map/)).toBeInTheDocument();
  });

  it("switches to the three timing sectors, with their lengths", async () => {
    const user = userEvent.setup();
    const { container } = render(<CircuitFigure circuit={CIRCUIT} name="Hermanos Rodriguez" layout={LAYOUT} />);

    expect(screen.getByRole("radio", { name: "Overtaking" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Sectors" }));

    expect(screen.getByText("3 sectors · 4.304 km lap")).toBeInTheDocument();
    expect(container.querySelectorAll("path[data-sector]")).toHaveLength(3);
    const key = screen.getByRole("list", { name: "Map key" });
    expect(within(key).getByText("S1 1.400 km")).toBeInTheDocument();
    expect(within(key).getByText("Lap 4.304 km")).toBeInTheDocument();
    expect(screen.getByText("Control line")).toBeInTheDocument();
    expect(screen.queryByText("A1")).not.toBeInTheDocument();
  });

  it("draws no sector marks, and keeps the dimmed track, when a timing line is at an unknown corner", async () => {
    const user = userEvent.setup();
    const layout: CircuitLayout = { ...LAYOUT, sector_lines: [anchor(null, "pit exit"), LAYOUT.sector_lines[1]] };
    const { container } = render(<CircuitFigure circuit={CIRCUIT} name="x" layout={layout} />);
    await user.click(screen.getByRole("radio", { name: "Sectors" }));

    expect(container.querySelectorAll("path[data-sector]")).toHaveLength(0);
  });

  it("leaves the overtake marks and key entries out when the note gives none", () => {
    const layout: CircuitLayout = { ...LAYOUT, overtake: { detection: null, activation: null } };
    render(<CircuitFigure circuit={CIRCUIT} name="x" layout={layout} />);

    expect(screen.queryByText("OT D · OT A")).not.toBeInTheDocument();
    expect(screen.queryByText("Overtake detection · ring")).not.toBeInTheDocument();
  });

  it("marks only the detection point when there is no activation point", () => {
    const layout: CircuitLayout = { ...LAYOUT, overtake: { detection: LAYOUT.overtake.detection, activation: null } };
    render(<CircuitFigure circuit={CIRCUIT} name="x" layout={layout} />);

    expect(screen.getByText("OT D")).toBeInTheDocument();
    expect(screen.queryByText("Overtake activation · diamond")).not.toBeInTheDocument();
  });

  it("marks only the activation point when there is no detection point", () => {
    const layout: CircuitLayout = { ...LAYOUT, overtake: { detection: null, activation: LAYOUT.overtake.activation } };
    render(<CircuitFigure circuit={CIRCUIT} name="x" layout={layout} />);

    expect(screen.getByText("OT A")).toBeInTheDocument();
    expect(screen.queryByText("Overtake detection · ring")).not.toBeInTheDocument();
  });
});

describe("CircuitZones", () => {
  it("quotes each zone's opening point in normal and low grip, and reads a closed one as Closed", () => {
    render(<CircuitZones layout={LAYOUT} />);

    const a1 = screen.getByRole("row", { name: /A1/ });
    expect(within(a1).getByText("60m after T17")).toBeInTheDocument();
    expect(within(a1).getByText("110m after T17")).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /A2/ })).getByText("Closed")).toBeInTheDocument();
    const overtake = screen.getByRole("row", { name: /Overtake/ });
    expect(within(overtake).getByText("Detection · 40m after T16")).toBeInTheDocument();
    expect(within(overtake).getByText("Activation · Exit T17")).toBeInTheDocument();
    expect(screen.getByText(/each zone is drawn to the next corner/)).toBeInTheDocument();
  });

  it("says so for an overtake point the note does not give, and has no zone rows without zones", () => {
    const layout: CircuitLayout = { ...LAYOUT, straight_mode: [], overtake: { detection: null, activation: null } };
    render(<CircuitZones layout={layout} />);

    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.getByText("Detection · Not given")).toBeInTheDocument();
    expect(screen.getByText("Activation · Not given")).toBeInTheDocument();
  });
});

describe("TyreAllocation", () => {
  it("lights the three nominated cells on the C1 to C6 scale and names the source", () => {
    const { container } = render(<TyreAllocation notes={FULL} />);

    const scale = screen.getByRole("img", {
      name: "Pirelli range C1 to C6; this weekend runs C2 hard, C3 medium, C4 soft",
    });
    expect(
      within(scale)
        .getAllByText(/^C\d$/)
        .map((cell) => cell.textContent),
    ).toEqual(["C1", "C2", "C3", "C4", "C5", "C6"]);
    expect([...container.querySelectorAll("[data-nominated]")].map((cell) => cell.textContent)).toEqual([
      "C2Hard",
      "C3Medium",
      "C4Soft",
    ]);
    expect(screen.getByText("FIA doc 13 · Pirelli Preview V2")).toBeInTheDocument();
  });

  it("says the preview is not published, and why one that is could not be read", () => {
    const { unmount } = render(<TyreAllocation notes={MEXICO_CITY_2026.notes.unpublished} />);
    expect(screen.getByText("Pirelli preview not published yet")).toBeInTheDocument();
    unmount();

    render(<TyreAllocation notes={MEXICO_CITY_2026.notes.unread} />);
    expect(screen.getByText("The Pirelli preview names 4 compounds, not 3.")).toBeInTheDocument();
  });
});
