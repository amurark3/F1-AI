import { describe, expect, it, vi } from "vitest";

import { fetchFromBackend } from "./backend";
import { REVALIDATE } from "./revalidate";
import { getSeasonStatus } from "./seasonStatus";

vi.mock("./backend", () => ({ fetchFromBackend: vi.fn().mockResolvedValue(null) }));

describe("getSeasonStatus", () => {
  it("asks for the status on the overview's clock, tagged so it can be revalidated alone", async () => {
    await getSeasonStatus();

    expect(fetchFromBackend).toHaveBeenCalledWith("/api/race-control/season-status", {
      revalidate: REVALIDATE.OVERVIEW,
      tags: ["season-status"],
    });
  });
});
