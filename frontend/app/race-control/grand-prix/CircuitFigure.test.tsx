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

const LOCK = "Unlocks when the FIA publishes this round's circuit map.";

/** The figure with the FIA note read, switched to one of its views. */
async function openView(view: "Overtaking" | "Sectors", layout: CircuitLayout = LAYOUT) {
  const user = userEvent.setup();
  const result = render(<CircuitFigure circuit={CIRCUIT} name="Hermanos Rodriguez" layout={layout} lock={null} />);
  await user.click(screen.getByRole("radio", { name: view }));
  return result;
}

describe("CircuitFigure", () => {
  it("opens on the plain circuit, as before, titled with its corners and lap", () => {
    render(<CircuitFigure circuit={CIRCUIT} name="Hermanos Rodriguez" layout={LAYOUT} lock={null} />);

    expect(screen.getByRole("radio", { name: "Circuit" })).toBeChecked();
    expect(screen.getByRole("img", { name: "Hermanos Rodriguez layout" })).toBeInTheDocument();
    expect(screen.getByText(`${CIRCUIT.map!.corners.length} corners · 4.304 km lap`)).toBeInTheDocument();
    expect(screen.queryByText("A1")).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Map key" })).not.toBeInTheDocument();
    expect(screen.getByText(/Zones · FIA doc 7 · Circuit Map/)).toBeInTheDocument();
  });

  it("locks overtaking and sectors, saying why, until the FIA note is read", async () => {
    const user = userEvent.setup();
    render(<CircuitFigure circuit={CIRCUIT} name="Hermanos Rodriguez" layout={null} lock={LOCK} />);

    expect(screen.getByText(`${CIRCUIT.map!.corners.length} corners`)).toBeInTheDocument();
    const sectors = screen.getByRole("radio", { name: "Sectors" });
    expect(sectors).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("radio", { name: "Overtaking" })).toHaveAttribute("aria-disabled", "true");
    await user.hover(sectors);
    expect(sectors).toHaveAccessibleDescription(LOCK);
    await user.click(sectors);
    expect(screen.getByRole("radio", { name: "Circuit" })).toBeChecked();
    expect(screen.getByText(/^Layout · /)).not.toHaveTextContent("Zones");
  });

  it("says the map is unavailable when the circuit has none", () => {
    render(<CircuitFigure circuit={{ ...CIRCUIT, map: null }} name="x" layout={LAYOUT} lock={null} />);

    expect(screen.getByText("Circuit map unavailable")).toBeInTheDocument();
  });

  it("shows overtaking: titled from the data, one labelled pill per zone, a key", async () => {
    await openView("Overtaking");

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
  });

  it("shows the three timing sectors, with their lengths", async () => {
    const { container } = await openView("Sectors");

    expect(screen.getByText("3 sectors · 4.304 km lap")).toBeInTheDocument();
    expect(container.querySelectorAll("path[data-sector]")).toHaveLength(3);
    const key = screen.getByRole("list", { name: "Map key" });
    expect(within(key).getByText("S1 1.400 km")).toBeInTheDocument();
    expect(within(key).getByText("Lap 4.304 km")).toBeInTheDocument();
    expect(screen.getByText("Control line")).toBeInTheDocument();
    expect(screen.queryByText("A1")).not.toBeInTheDocument();
  });

  it("draws no sector marks, and keeps the dimmed track, when a timing line is at an unknown corner", async () => {
    const { container } = await openView("Sectors", {
      ...LAYOUT,
      sector_lines: [anchor(null, "pit exit"), LAYOUT.sector_lines[1]],
    });

    expect(container.querySelectorAll("path[data-sector]")).toHaveLength(0);
  });

  it("leaves the overtake marks and key entries out when the note gives none", async () => {
    await openView("Overtaking", { ...LAYOUT, overtake: { detection: null, activation: null } });

    expect(screen.queryByText("OT D · OT A")).not.toBeInTheDocument();
    expect(screen.queryByText("Overtake detection · ring")).not.toBeInTheDocument();
  });

  it("marks only the detection point when there is no activation point", async () => {
    await openView("Overtaking", { ...LAYOUT, overtake: { detection: LAYOUT.overtake.detection, activation: null } });

    expect(screen.getByText("OT D")).toBeInTheDocument();
    expect(screen.queryByText("Overtake activation · diamond")).not.toBeInTheDocument();
  });

  it("marks only the activation point when there is no detection point", async () => {
    await openView("Overtaking", { ...LAYOUT, overtake: { detection: null, activation: LAYOUT.overtake.activation } });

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
