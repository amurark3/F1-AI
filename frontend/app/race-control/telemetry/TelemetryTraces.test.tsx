import { render, screen } from "@testing-library/react";
import { cloneElement, isValidElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { traceRows } from "./headToHeadModel";
import { TelemetryTraces } from "./TelemetryTraces";

import type * as Recharts from "recharts";

vi.mock("recharts", async (importOriginal) => {
  const recharts = await importOriginal<typeof Recharts>();
  return {
    ...recharts,
    ResponsiveContainer: ({ children }: { children: ReactNode }) =>
      isValidElement<{ width?: number; height?: number }>(children)
        ? cloneElement(children, { width: 480, height: 200 })
        : null,
  };
});

const ROWS = traceRows({ distance: [0, 500, 1000], delta: [0, 0, 0] });

describe("TelemetryTraces fade lanes", () => {
  it("draws each zone in the colour passed in for its driver", () => {
    const colours = { a: "rgb(1, 2, 3)", b: "rgb(4, 5, 6)" };
    render(
      <TelemetryTraces
        rows={ROWS}
        colours={colours}
        codes={{ a: "ANT", b: "VER" }}
        fades={{ a: [[0, 500]], b: [[500, 1000]] }}
      />,
    );
    const lanes = screen.getByRole("group", { name: "Full-throttle speed loss" });
    expect(lanes.querySelector<HTMLElement>('[data-zone="0-500"]')?.style.backgroundColor).toBe(colours.a);
    expect(lanes.querySelector<HTMLElement>('[data-zone="500-1000"]')?.style.backgroundColor).toBe(colours.b);
  });

  it("draws no lanes without fades", () => {
    render(<TelemetryTraces rows={ROWS} colours={{ a: "#111", b: "#222" }} codes={{ a: "ANT", b: "VER" }} />);
    expect(screen.queryByRole("group", { name: "Full-throttle speed loss" })).not.toBeInTheDocument();
  });
});
