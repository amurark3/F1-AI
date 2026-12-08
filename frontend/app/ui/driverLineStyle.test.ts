import { expect, it } from "vitest";

import { driverLineStyles } from "./driverLineStyle";

it("dashes repeat teams, including aliases, and keeps unassigned drivers solid", () => {
  const teams = ["Red Bull Racing", null, "Red Bull", "Ferrari", null, ""];
  expect(driverLineStyles(teams, (team) => team).map(({ dashed }) => dashed)).toEqual([
    false,
    false,
    true,
    false,
    false,
    false,
  ]);
});
