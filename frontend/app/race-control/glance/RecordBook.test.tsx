import { screen } from "@testing-library/react";
import { http, HttpResponse, type JsonBodyType } from "msw";
import { describe, expect, it } from "vitest";

import { CHAMPION_STATS } from "@/test/fixtures";
import { CHAMPIONS } from "@/test/fixtures/champions";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { RecordBook } from "./RecordBook";

function serve(
  latest: JsonBodyType = CHAMPIONS.latest as JsonBodyType,
  stats: JsonBodyType = CHAMPION_STATS as JsonBodyType,
) {
  server.use(
    http.get(apiUrl("/api/champions/latest"), () => HttpResponse.json(latest)),
    http.get(apiUrl("/api/champions/stats"), () => HttpResponse.json(stats)),
  );
}

describe("RecordBook", () => {
  it("leads with the latest champion's record, then the all-time ones", async () => {
    serve();
    renderWithProviders(<RecordBook raceName="the Abu Dhabi Grand Prix" />);

    expect(await screen.findByText("20 y 68 d")).toBeInTheDocument();
    const card = screen.getByRole("link", { name: /Antonelli joins the list/ });
    expect(card).toHaveAttribute("href", "/race-control/champions");
    expect(card).toHaveTextContent("Youngest champion ever · Vettel was 23 y 134 d in 2010");
    expect(card).toHaveTextContent("1953Italy's last champion before him · Alberto Ascari");
    expect(card).toHaveTextContent("36thdifferent World Champion since 1950");
    expect(await screen.findByText("Most drivers' titles · Hamilton and Schumacher")).toBeInTheDocument();
    expect(card).toHaveTextContent("16Most constructors' titles · Ferrari");
  });

  it("links the archive, the rulebook and the engineer", () => {
    serve();
    renderWithProviders(<RecordBook raceName="the Abu Dhabi Grand Prix" />);
    expect(screen.getByRole("link", { name: /Every champion/ })).toHaveAttribute("href", "/race-control/champions");
    expect(screen.getByRole("link", { name: /FIA regulations/ })).toHaveAttribute("href", "/race-control/rulebook");
    const engineer = screen.getByRole("link", { name: /Ask the engineer/ });
    expect(engineer).toHaveAttribute("href", "/race-control/engineer");
    expect(engineer).toHaveTextContent("Ask about the Abu Dhabi Grand Prix, the rules, or any season since 1950");
  });

  it("names the archive alone while the champions are not in", () => {
    serve(null, null);
    renderWithProviders(<RecordBook raceName={undefined} />);
    expect(screen.getByRole("link", { name: /World champions/ })).toHaveTextContent("Every title since 1950");
    expect(screen.getByRole("link", { name: /Ask the engineer/ })).toHaveTextContent("Ask about this weekend");
  });
});
