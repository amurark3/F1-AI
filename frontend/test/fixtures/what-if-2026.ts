import type { WhatIfResponse } from "@/app/race-control/standings/whatIfModel";

const ant = {
  id: "kimi-antonelli",
  name: "Kimi Antonelli",
  last_name: "Antonelli",
  code: "ANT",
  team_id: "mercedes",
  team_name: "Mercedes",
};
const ham = {
  id: "lewis-hamilton",
  name: "Lewis Hamilton",
  last_name: "Hamilton",
  code: "HAM",
  team_id: "ferrari",
  team_name: "Ferrari",
};
const rus = {
  id: "george-russell",
  name: "George Russell",
  last_name: "Russell",
  code: "RUS",
  team_id: "mercedes",
  team_name: "Mercedes",
};

/** After round 9 of 2026, Hamilton wins round 10 (the real model's figures, as in the mockup). */
export const WHAT_IF_2026: WhatIfResponse = {
  year: 2026,
  kind: "drivers",
  available: true,
  reason: null,
  after_round: 9,
  at: { round: 10, code: "BEL", name: "Belgian Grand Prix", sprint: false },
  fixed: { driver: ham, finish: "P1" },
  field: [ant, rus, ham],
  rows: [
    { entrant: ant, before: 63.5, after: 53.4 },
    { entrant: ham, before: 17.2, after: 31.6 },
    { entrant: rus, before: 18.4, after: 14.3 },
  ],
  actual: {
    result: "P1",
    driver_result: "P4",
    odds: [
      { entrant: ant, pct: 81.3 },
      { entrant: ham, pct: 14.1 },
      { entrant: rus, pct: 3.8 },
    ],
  },
  simulations: 10000,
};
