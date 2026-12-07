import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SectorTable, TrackMarks } from "./GhostSectors";

const CODES = { a: "ANT", b: "VER" };
const COLOURS = { a: "#27f4d2", b: "#3671c6" };
const MAP = { distance: [0, 100, 200, 300], x: [0, 100, 100, 0], y: [0, 0, 100, 100] };

describe("TrackMarks", () => {
  it("draws the start/finish line, both sector ends and the three sector labels", () => {
    const { container } = render(
      <svg>
        <TrackMarks map={MAP} lapLength={300} ends={[100, 200]} stroke={2} fontSize={6} />
      </svg>,
    );
    expect(container.querySelector('[data-testid="ghost-start"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-testid="ghost-sector-end"]')).toHaveLength(2);
    expect(screen.getByText("Start/Finish")).toBeTruthy();
    expect(["S1", "S2", "S3"].map((label) => screen.getByText(label))).toHaveLength(3);
  });

  it("keeps the start/finish line but no sectors when the splits are missing", () => {
    const { container } = render(
      <svg>
        <TrackMarks map={MAP} lapLength={300} ends={[]} stroke={2} fontSize={6} />
      </svg>,
    );
    expect(container.querySelector('[data-testid="ghost-start"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-testid="ghost-sector-end"]')).toHaveLength(0);
    expect(screen.queryByText("S1")).toBeNull();
  });
});

describe("SectorTable", () => {
  it("shows each car's split once through, the faster car and its margin", () => {
    render(
      <SectorTable
        rows={[
          { sector: 1, a: 27.225, b: 27.503, faster: "a" },
          { sector: 2, a: 28.686, b: 28.5, faster: "b" },
          { sector: 3, a: 27.6, b: null, faster: null },
        ]}
        codes={CODES}
        colours={COLOURS}
      />,
    );
    const table = screen.getByRole("table", { name: "Sector times, shown as each car completes the sector" });
    const [, s1, s2, s3] = within(table).getAllByRole("row");
    expect(s1.textContent).toBe("S127.22527.503ANT 0.278");
    expect(s2.textContent).toBe("S228.68628.500VER 0.186");
    expect(s3.textContent).toBe("S327.600——");
  });

  it("says level for a dead heat and is absent without splits", () => {
    const { rerender } = render(
      <SectorTable rows={[{ sector: 1, a: 30, b: 30, faster: "even" }]} codes={CODES} colours={COLOURS} />,
    );
    expect(screen.getByText("Level")).toBeTruthy();
    rerender(<SectorTable rows={[]} codes={CODES} colours={COLOURS} />);
    expect(screen.queryByRole("table")).toBeNull();
  });
});
