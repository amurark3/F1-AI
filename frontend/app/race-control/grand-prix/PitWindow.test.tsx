import { render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { cloneElement, isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { PitDot } from "./PitChart";
import { PitWindow } from "./PitWindow";

import type { PitData } from "./pitWindowModel";
import type * as Recharts from "recharts";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));

beforeEach(() => {
  vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
});

// jsdom has no layout, so the responsive wrapper would measure 0 x 0: give the chart a size.
vi.mock("recharts", async (importOriginal) => {
  const recharts = await importOriginal<typeof Recharts>();
  return {
    ...recharts,
    ResponsiveContainer: ({ children }: { children: ReactNode }) =>
      isValidElement<{ width?: number; height?: number }>(children)
        ? cloneElement(children, { width: 640, height: 260 })
        : null,
  };
});

const READ: PitData = {
  race_laps: 58,
  pit_loss: { seconds: 21, spread: 0.8, stops: 31, source: { year: 2025, round: 24 } },
  compounds: [
    { compound: "HARD", rate: 0.04, spread: 0.01, laps: 64, source: "practice" },
    { compound: "MEDIUM", rate: 0.08, spread: 0.02, laps: 50, source: "last_year" },
  ],
  unread: null,
};

const DRIVERS = [
  { code: "VER", name: "Max Verstappen", team: "Red Bull", position: 1, points: 100, wins: 3 },
  { code: "NOR", name: "Lando Norris", team: "McLaren", position: 2, points: 90, wins: 2 },
];

function backend(pit: unknown, drivers: unknown = DRIVERS) {
  server.use(
    http.get(apiUrl("/api/race-control/pit-window/:year/:round"), () => HttpResponse.json(pit as PitData)),
    http.get(apiUrl("/api/race-control/drivers/:year"), () => HttpResponse.json({ drivers } as never)),
  );
}

async function open(pit: unknown = READ, drivers: unknown = DRIVERS) {
  backend(pit, drivers);
  const view = renderWithProviders(<PitWindow year={2026} round={24} />);
  await screen.findByLabelText("Car");
  return view;
}

describe("PitWindow", () => {
  it("titles the chart from the best stop lap and shows the verdict", async () => {
    await open();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Stopping on lap 21 puts VER 2.8 s ahead of NOR",
    );
    expect(screen.getByRole("img", { name: /Stopping on lap 21/ })).toBeInTheDocument();
    expect(screen.getByText(/Best lap to stop/)).toHaveTextContent("21");
    expect(screen.getByText(/Works from lap/)).toHaveTextContent("21 to 24");
    expect(screen.getByText(/Spread/)).toHaveTextContent("±");
    expect(screen.getByText(/median of 31 stops in the 2025 race here/)).toBeInTheDocument();
    expect(screen.getByText(/HARD 0.04 s\/lap from practice/)).toBeInTheDocument();
  });

  it("title says no stop works when every gap is negative", async () => {
    const { user } = await open();
    const gap = screen.getByLabelText("Gap behind rival (s)");
    await user.clear(gap);
    await user.type(gap, "30");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("No stop lap gets VER ahead of NOR");
    expect(screen.getByText("No stop lap leaves the car ahead")).toBeInTheDocument();
  });

  it("asks for pit loss when the backend has none", async () => {
    const { user } = await open({ ...READ, pit_loss: null, unread: "No race here last year" });
    expect(
      screen.getByText(/No race here last year\. Not enough data to read pit lane loss \(s\)/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("The window is drawn once the missing numbers are typed in.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Pit lane loss (s)"), "21");
    expect(screen.getByRole("img", { name: /Stopping on lap/ })).toBeInTheDocument();
  });

  it("asks for a wear rate and the race length when they are unread", async () => {
    const { user } = await open({ ...READ, race_laps: null, compounds: [READ.compounds[0]] });
    expect(screen.getByText(/race laps, medium wear rate \(s\/lap\)/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Race laps"), "58");
    await user.type(screen.getByLabelText("MEDIUM wear rate (s/lap)"), "0.08");
    expect(screen.getByRole("img", { name: /Stopping on lap/ })).toBeInTheDocument();
  });

  it("switches to the overcut and changes cars and tyres", async () => {
    const { user } = await open();
    await user.click(screen.getByRole("radio", { name: "Overcut" }));
    expect(screen.getByText(/Pit window · overcut/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Car"), "NOR");
    await user.selectOptions(screen.getByLabelText("Rival"), "VER");
    await user.click(within(screen.getByRole("radiogroup", { name: "Car on" })).getByRole("radio", { name: "S" }));
    await user.click(within(screen.getByRole("radiogroup", { name: "Rival on" })).getByRole("radio", { name: "H" }));
    await user.click(within(screen.getByRole("radiogroup", { name: "Both fit" })).getByRole("radio", { name: "M" }));
    expect(screen.getByText(/Gap to VER once both have stopped/)).toBeInTheDocument();
  });

  it("takes the ages and the rival's stop lap as typed", async () => {
    const { user } = await open();
    const type = async (label: string, text: string) => {
      const field = screen.getByLabelText(label);
      await user.clear(field);
      await user.type(field, text);
    };
    await type("Car tyre age (laps)", "4");
    await type("Rival tyre age (laps)", "18");
    await type("Rival stops on lap", "30");
    expect(screen.getByText(/stays out until lap 30/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/^Stopping on lap \d+ puts VER/);
  });

  it("waits for a lap number when a field is cleared or the rival has already stopped", async () => {
    const { user } = await open();
    await user.clear(screen.getByLabelText("Lap now"));
    expect(screen.getByText("Set the rival's stop for a lap after the current lap.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Lap now"), "30");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("needs two drivers", async () => {
    backend(READ, [DRIVERS[0]]);
    renderWithProviders(<PitWindow year={2026} round={24} />);
    expect(await screen.findByText("The pit window needs two drivers on the entry list.")).toBeInTheDocument();
  });

  it("says so when the pit window cannot be read at all", async () => {
    backend({ error: "boom" });
    renderWithProviders(<PitWindow year={2026} round={24} />);
    expect(await screen.findByText("Pit window unavailable")).toBeInTheDocument();
  });
});

describe("PitDot", () => {
  const point = { lap: 20, gap: 1, low: 0, high: 2 };

  it("draws nothing until Recharts has placed the point", () => {
    const { container } = render(
      <svg>
        <PitDot bestLap={20} />
      </svg>,
    );
    expect(container.querySelector("circle")).toBeNull();
  });

  it("rings the best lap and colours by who is ahead", () => {
    const { container } = render(
      <svg>
        <PitDot cx={1} cy={2} payload={point} bestLap={20} />
        <PitDot cx={1} cy={2} payload={{ ...point, lap: 21, gap: -1 }} bestLap={20} />
      </svg>,
    );
    const [best, other] = Array.from(container.querySelectorAll("circle"));
    expect(best.getAttribute("r")).toBe("6");
    expect(other.getAttribute("r")).toBe("3.5");
    expect(other.getAttribute("fill")).not.toBe(best.getAttribute("fill"));
  });
});
