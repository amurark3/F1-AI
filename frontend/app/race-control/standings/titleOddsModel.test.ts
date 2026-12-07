import { describe, expect, it } from "vitest";

import { rc } from "@/app/ui/tokens";

import {
  chartRows,
  contenders,
  entrantColor,
  entrantLabel,
  formatPct,
  oddsTitle,
  roundIndexOf,
  roundSummary,
  type OddsEntrant,
  type OddsRound,
  type TitleOddsResponse,
} from "./titleOddsModel";

const entrant = (id: string, team: string | null = "mercedes", extra: Partial<OddsEntrant> = {}): OddsEntrant => ({
  id,
  name: `${id} full`,
  last_name: id,
  code: id.slice(0, 3).toUpperCase(),
  team_id: team,
  team_name: team === "mercedes" ? "Mercedes" : "Ferrari",
  ...extra,
});

const ANT = entrant("antonelli");
const RUS = entrant("russell");
const LEC = entrant("leclerc", "ferrari");

const round = (n: number, odds: Array<[OddsEntrant, number]>, decided = false): OddsRound => ({
  round: n,
  code: `R${n}`,
  decided,
  odds: odds.map(([who, pct]) => ({ entrant: who, pct, points: 10 * n })),
});

const response = (rounds: OddsRound[], changes: Partial<TitleOddsResponse> = {}): TitleOddsResponse => ({
  year: 2026,
  kind: "drivers",
  available: true,
  reason: null,
  model: {
    form_races: 10,
    tau: 12,
    simulations: 10000,
    backtest: { model: 0.3, leader: 0.5, points: 0.4, seasons: [2016, 2025] },
  },
  decided: null,
  rounds,
  ...changes,
});

describe("formatPct", () => {
  it.each([
    [32.84, false, "32.8 %"],
    [100, true, "100 %"],
    [99.97, false, ">99.9 %"],
    [100, false, ">99.9 %"],
    [0.04, false, "<0.1 %"],
    [0, false, "<0.1 %"],
    [0.8, true, "0.8 %"],
  ])("%s (decided %s) reads %s", (pct, decided, text) => {
    expect(formatPct(pct, decided)).toBe(text);
  });
});

describe("entrants", () => {
  it("colours a driver by their team and a constructor by its own name", () => {
    expect(entrantColor(ANT, "drivers")).toBe("#27F4D2");
    expect(entrantColor({ id: "ferrari", name: "Ferrari" }, "constructors")).toBe("#E8002D");
  });

  it("gives a driver with no team the neutral colour", () => {
    expect(entrantColor(entrant("rookie", null, { team_name: null }), "drivers")).toBe("#6B7280");
  });

  it("names a driver by surname and a constructor by name", () => {
    expect(entrantLabel(ANT, "drivers")).toBe("antonelli");
    expect(entrantLabel({ id: "ferrari", name: "Ferrari" }, "constructors")).toBe("Ferrari");
  });
});

describe("contenders", () => {
  const rounds = [
    round(1, [
      [RUS, 40],
      [ANT, 30],
      [LEC, 8],
    ]),
    round(2, [
      [ANT, 60],
      [RUS, 20],
      [LEC, 9.9],
    ]),
  ];

  it("keeps those who reached 10 %, biggest peak first, the teammate dashed", () => {
    const lines = contenders(rounds, "drivers");
    expect(lines.map((l) => [l.entrant.id, l.dashed])).toEqual([
      ["antonelli", false],
      ["russell", true],
    ]);
  });

  it("keeps lower-ranked contenders in the chart in the context colour", () => {
    const odds: Array<[OddsEntrant, number]> = [
      ANT,
      RUS,
      LEC,
      entrant("hamilton", "ferrari"),
      entrant("norris", "mclaren"),
    ].map((driver, index) => [driver, 30 - index * 5]);
    const lines = contenders([round(1, odds)], "drivers");
    expect(lines).toHaveLength(5);
    expect(lines.at(-1)?.color).toBe(rc.dim);
  });

  it("never dashes a constructor", () => {
    const team = (id: string) => ({ id, name: id });
    const lines = contenders(
      [
        round(1, [
          [team("a"), 50],
          [team("b"), 40],
        ]),
      ],
      "constructors",
    );
    expect(lines.map((l) => l.dashed)).toEqual([false, false]);
  });
});

describe("chartRows", () => {
  it("has a row per round with 0 for a line absent from its list", () => {
    const rounds = [
      round(1, [
        [RUS, 40],
        [ANT, 30],
      ]),
      round(2, [[ANT, 60]]),
    ];
    expect(chartRows(rounds, contenders(rounds, "drivers"))).toEqual([
      { round: 1, code: "R1", antonelli: 30, russell: 40 },
      { round: 2, code: "R2", antonelli: 60, russell: 0 },
    ]);
  });
});

describe("oddsTitle", () => {
  it("says since when the favourite has led and when it was decided", () => {
    const rounds = [
      round(1, [
        [RUS, 50],
        [ANT, 20],
      ]),
      round(2, [[ANT, 55]]),
      round(3, [
        [RUS, 40],
        [ANT, 39],
      ]),
      round(4, [[ANT, 70]]),
      round(5, [[ANT, 100]], true),
    ];
    const title = oddsTitle(response(rounds, { decided: { round: 5, entrant: ANT } }));
    expect(title).toBe("antonelli favourite from round 4, decided in round 5");
  });

  it("counts from round 1 when the favourite never lost the lead", () => {
    const rounds = [round(1, [[ANT, 50]]), round(2, [[ANT, 100]], true)];
    expect(oddsTitle(response(rounds, { decided: { round: 2, entrant: ANT } }))).toBe(
      "antonelli favourite from round 1, decided in round 2",
    );
  });

  it("gives the favourite's chance while the title is open", () => {
    const rounds = [
      round(1, [
        [RUS, 50],
        [ANT, 20],
      ]),
      round(2, [
        [RUS, 62],
        [ANT, 30],
      ]),
    ];
    expect(oddsTitle(response(rounds))).toBe("russell 62.0 % after round 2");
  });

  it("names a constructor by its name", () => {
    const ferrari = { id: "ferrari", name: "Ferrari" };
    expect(oddsTitle(response([round(1, [[ferrari, 80]])], { kind: "constructors" }))).toBe(
      "Ferrari 80.0 % after round 1",
    );
  });

  it("is null with nothing to say", () => {
    expect(oddsTitle(response([]))).toBeNull();
    expect(oddsTitle(response([round(1, [])]))).toBeNull();
  });
});

describe("roundSummary", () => {
  it("lists those at 0.5 % or more and counts the rest", () => {
    const summary = roundSummary(
      round(3, [
        [RUS, 70],
        [ANT, 29.7],
        [LEC, 0.3],
      ]),
      false,
    );
    expect(summary.rows.map((r) => r.entrant.id)).toEqual(["russell", "antonelli"]);
    expect(summary.rest).toBe(1);
    expect(summary.leader?.points).toBe(30);
  });

  it("lists everyone of a decided round, however small", () => {
    expect(roundSummary(round(5, [[ANT, 100]], true), true).rows).toHaveLength(1);
    expect(
      roundSummary(
        round(
          5,
          [
            [ANT, 99.8],
            [RUS, 0.2],
          ],
          true,
        ),
        true,
      ).rows,
    ).toHaveLength(2);
  });

  it("has no leader when the round lists nobody", () => {
    expect(roundSummary(round(1, []), false).leader).toBeUndefined();
  });
});

describe("roundIndexOf", () => {
  it.each([
    [{ activeTooltipIndex: 3 }, 3],
    [{ activeTooltipIndex: "4" }, 4],
    [{ activeTooltipIndex: undefined }, null],
    [{ activeTooltipIndex: "x" }, null],
  ])("reads %j as %s", (state, index) => {
    expect(roundIndexOf(state)).toBe(index);
  });
});
