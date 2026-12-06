import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { cloneElement, isValidElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { ModelCalibration } from "./ModelCalibration";

import type { CalibrationResponse } from "./calibrationModel";
import type * as Recharts from "recharts";

// The readiness probe is a shared singleton that would ask for /api/ready: say the server is up.
vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: () => ({ status: "ready" }) }));

// jsdom has no layout: give the responsive wrapper a size.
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

const target = (brier: number, bins: Array<[number, number, number]>) => ({
  brier,
  grid_baseline_brier: 0.0741,
  calls: 2952,
  reliability: bins.map(([pred, obs, n]) => ({ pred, obs, n })),
});

const DATA: CalibrationResponse = {
  targets: {
    win: target(0.03, [[40, 38, 50]]),
    podium: target(0.0612, [
      [5, 4, 1820],
      [25, 28.4, 190],
      [75, 71, 74],
    ]),
    points: target(0.15, [[60, 58, 100]]),
    dnf: target(0.14, [[3, 4, 900]]),
  },
  races: 135,
  seasons: [2019, 2026],
  generated_at: "2026-12-01T00:00:00+00:00",
};

const URL = "/api/predictions/calibration";

describe("ModelCalibration", () => {
  it("switching target redraws and retitles", async () => {
    server.use(http.get(apiUrl(URL), () => HttpResponse.json(DATA)));
    const { user } = renderWithProviders(<ModelCalibration />);

    expect(
      await screen.findByRole("heading", { level: 2, name: "When it says 25%, it happens 28% of the time" }),
    ).toBeInTheDocument();
    expect(screen.getByText("0.061")).toBeInTheDocument();
    expect(screen.getByText("grid order alone 0.074")).toBeInTheDocument();
    expect(screen.getByText("2,952")).toBeInTheDocument();
    expect(screen.getByText(/Podium calls, 135 races, 2019–2026/)).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(4);

    await user.click(screen.getByRole("radio", { name: "Win" }));

    expect(
      screen.getByRole("heading", { level: 2, name: "When it says 40%, it happens 38% of the time" }),
    ).toBeInTheDocument();
    expect(screen.getByText("0.030")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);

    await user.click(screen.getByRole("radio", { name: "DNF" }));

    // Every band is below 20%, so there is no finding to state.
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(screen.getByText("How often the model is right")).toBeInTheDocument();
  });

  it("no calibration shows the empty state, not a broken chart", async () => {
    server.use(http.get(apiUrl(URL), () => HttpResponse.json({ error: "No calibration yet" }, { status: 404 })));
    const { container } = renderWithProviders(<ModelCalibration />);

    expect(await screen.findByText(/Not available yet/)).toBeInTheDocument();
    expect(container.querySelector("svg")).toBeNull();
    expect(screen.queryByText("0.000")).not.toBeInTheDocument();
  });

  it("says the section is unavailable, with a retry, when the request fails otherwise", async () => {
    server.use(http.get(apiUrl(URL), () => HttpResponse.json({}, { status: 500 })));
    renderWithProviders(<ModelCalibration />);

    expect(await screen.findByText("Model calibration unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
