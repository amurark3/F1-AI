import { act, fireEvent, render, screen } from "@testing-library/react";
import { useReducedMotion } from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GhostReplay } from "./GhostReplay";
import { COMPARISON } from "./telemetryTestData";

import type * as FramerMotion from "framer-motion";

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: vi.fn(),
}));

const CODES = { a: "ANT", b: "RUS" };
const COLOURS = { a: "#27F4D2", b: "#9fb4c8" };
const DATA = { ...COMPARISON, map: { distance: [0, 1000, 2000], x: [0, 100, 0], y: [0, 0, 50] } };

function setup(data = DATA) {
  return render(<GhostReplay data={data} codes={CODES} colours={COLOURS} />);
}
const dot = (code: string) => screen.getByTestId(`ghost-${code}`).getAttribute("transform");

describe("GhostReplay", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(useReducedMotion).mockReturnValue(false);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts paused at the line with both dots together, titled by who is ahead", () => {
    setup();
    expect(screen.getByRole("heading", { level: 2, name: "Level" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    expect(dot("ANT")).toBe(dot("RUS"));
    expect(screen.getByText("Modelled")).toBeInTheDocument();
  });

  it("plays, moves the dots, and pauses where it is", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    const scrub = screen.getByRole("slider", { name: "Replay position" });
    const moved = Number((scrub as HTMLInputElement).value);
    expect(moved).toBeGreaterThan(2);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(Number((scrub as HTMLInputElement).value)).toBe(moved);
    expect(screen.getByRole("heading", { level: 2, name: "ANT ahead" })).toBeInTheDocument();
  });

  it("runs faster at 8x", () => {
    setup();
    fireEvent.click(screen.getByRole("radio", { name: "8×" }));
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(Number(screen.getByRole("slider").getAttribute("value"))).toBeGreaterThan(7);
  });

  it("jumps the dots with the scrubber and announces the gap in a polite region, at most every 500 ms", () => {
    setup();
    const before = dot("ANT");
    fireEvent.change(screen.getByRole("slider", { name: "Replay position" }), { target: { value: "50" } });
    expect(dot("ANT")).not.toBe(before);
    const live = screen.getByText(/m on track/).parentElement!;
    expect(live).toHaveAttribute("aria-live", "polite");
    const held = live.textContent;
    fireEvent.change(screen.getByRole("slider"), { target: { value: "60" } });
    expect(live.textContent).toBe(held);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(live.textContent).not.toBe(held);
    expect(live.textContent).toMatch(/km\/h/);
  });

  it("offers only the scrubber under reduced motion", () => {
    vi.mocked(useReducedMotion).mockReturnValue(true);
    setup();
    expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
    expect(screen.getByText(/drag the scrubber/)).toBeInTheDocument();
    const before = dot("ANT");
    fireEvent.change(screen.getByRole("slider"), { target: { value: "50" } });
    expect(dot("ANT")).not.toBe(before);
  });

  it("treats an unknown reduced-motion preference as motion allowed", () => {
    vi.mocked(useReducedMotion).mockReturnValue(null);
    setup();
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
  });

  it("renders nothing without a map", () => {
    const { container } = setup({ ...DATA, map: undefined } as never);
    expect(container).toBeEmptyDOMElement();
  });
});
