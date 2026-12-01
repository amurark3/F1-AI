# Circuit zones and tyre allocation

Approved 2026-11-30. Mockup: `mockup.html` in this folder (Qatar 2026, real geometry).

## What and why

Every 2026 round in the Grand Prix hub (Weekend tab hero) shows:

1. **Tyre allocation, for strategy.** The weekend's three Pirelli slicks as Hard / Medium / Soft with their C-numbers, on a C1–C6 scale so the reader sees where the allocation sits in the range.
2. **Where overtaking happens.** The circuit map's **Overtaking** view draws the 2026 straight-mode zones (A1…An) and the overtake detection / activation points. The **Sectors** view colours timing sectors 1, 2 and 3 with the FIA lengths. A zone table under the hero gives each zone's opening point in normal and low grip, quoted from the FIA.

2026 has no DRS. OpenF1's `drs` channel is `null` all season and race control only says "OVERTAKE ENABLED". The only source for zone positions is the FIA **Circuit Map** competition note. Its PDF text gives every point as a distance from a corner ("60m after T3"). The map places corners already, so each point lands on the MultiViewer outline.

## Decisions

- **Source:** FIA documents already in the store (`app/data/fia_documents`). Pirelli Preview → compounds; "Competition Notes - Circuit Map, …" → sectors, zones, overtake points. The highest-numbered document of each that parses wins (V2/V3 supersede). If nothing parses, the section says so; never infer.
- **Pirelli range is C1–C6.** The parser regex stops at C5 today; Las Vegas 2026 uses C6.
- **Zone end:** the FIA gives only where a zone opens. Draw it to the next corner (straight mode closes under braking); the explanation line says so.
- **Two map views** behind a `Segmented` toggle, Overtaking first. Sectors and zones on one map read badly.
- **New tokens:** `--f1-straight-mode: #00ff78` (the zone colour; straight mode replaced DRS) and `--rc-sector-1: #3fc6dc`, `--rc-sector-2: #e46fc0`, `--rc-sector-3: #ff9a4d` (no other colour in the system is free of meaning).
- **Scope:** Grand Prix hub only. Command Center hero (`weekend/WeekendHero.tsx`) is out of scope.
- **No new document kind.** The circuit-map document stays `other` in the weekend feed; the builder finds it by title.

## Contract: `GET /api/race-control/circuit-notes/{year}/{round}`

```jsonc
{
  "year": 2026, "round": 23,
  "tyres": {                       // null when no Pirelli preview parsed
    "hard": "C1", "medium": "C2", "soft": "C3",
    "q3": null,                    // as TyreNomination
    "mandatory_race": [],
    "source": { "number": 13, "title": "Doc 13 - Competition Notes - Pirelli Preview V2", "url": "https://…", "published_at": "2026-11-27T…Z" }
  },
  "tyres_unread": null,            // string reason when a preview exists but none parsed; else null
  "layout": {                      // null when no circuit-map note parsed
    "lap_km": 5.419,
    "sectors_km": [2.073, 1.594, 1.752],          // S1, S2, S3
    "sector_lines": [Anchor, Anchor],             // end of S1 (INTERMEDIATE 1 [S1]), end of S2 (INTERMEDIATE 2 [S2])
    "speed_trap": Anchor | null,
    "straight_mode": [                            // [] when the note says N/A (Monaco)
      { "zone": "A1", "normal_grip": Anchor, "low_grip": Anchor | null }   // low_grip null = closed in low grip ("N/A")
    ],
    "overtake": { "detection": Anchor | null, "activation": Anchor | null },
    "source": { …same shape as tyres.source }
  },
  "layout_unread": null,
  // on failure, the usual client_error envelope with tyres/layout null
}
```

`Anchor = { "text": "40m after T16 / 10m after Pit Exit", "corner": 16, "offset_m": 40 }`.
`text` is the FIA wording verbatim (whitespace normalised). `corner` and `offset_m` come from the first `<n>m (after|before) T<k>` or `Exit T<k>` in it: "before" is negative and "Exit T16" is `offset_m: 0`. `corner` is null when no corner is named; the frontend then lists the text but draws nothing.

## Task A: backend (worktree, one agent)

Files: `app/data/fia_documents/parsers/pirelli.py`, new `app/data/fia_documents/parsers/circuit_map.py`, new `app/data/fia_documents/circuit_notes.py` (builder + TTL cache, same pattern as `feed._events`), route in `app/api/routers/race_control.py`, tests. Fixtures (real 2026 PDF text, already committed): `tests/fixtures/fia_documents/circuit_notes_2026/`.

1. TDD: Pirelli accepts C1–C6 (Las Vegas fixture). Existing tests stay green.
2. TDD: `parse_circuit_map(text) -> CircuitMapNotes` (frozen dataclasses). It must pass all six circuit-map fixtures: Qatar (4 zones, A3 low grip N/A, pit-exit alternative), Monaco (zones N/A, OT points only), Las Vegas (3 zones, text out of order: A3's values inline on its line), Azerbaijan (2 zones), Italy (4 zones), Australia. The text order is jumbled but stable: the CIRCUIT DATA block lists S3/S2/S1 headings, then the lengths in **S3, S2, S1** order, then speed trap, I2, I1 anchors; the zone block lists zone names, then N normal-grip activations, then N low-grip activations, then OT detection and OT activation. Check that the three sector lengths sum to the lap within 0.01 km, else raise `DocumentParseError`. Assert the expected values for every fixture by reading the PDF text yourself, not by trusting the parser.
3. TDD: the builder picks the highest-numbered parsing document of each kind for the round (`fia_event` + `store.load_event`) and returns the contract. Add the route with the usual `client_error` envelope.
4. Gates: `.venv/bin/python -m pytest -q` (100 %), `ruff check`, `ruff format`. Update `docs/DATA_SOURCES.md` (Context row: C1–C6, circuit map → zones).

## Task B: frontend (worktree, one agent)

Files: `app/globals.css` + `app/ui/tokens.ts` (+ test), new `app/race-control/grand-prix/circuitNotes.ts` (types + pure geometry), new `TyreAllocation.tsx`, new `CircuitZones*.tsx` as needed, `WeekendTabHero.tsx`, `app/ui/CircuitMap.tsx` (extend: optional overlay layer and a dimmed track; never a look-alike map), tests, MSW handlers, one Playwright spec.

1. Tokens (above) in `globals.css` `:root` and `@theme inline`, mirrored in `tokens.ts`; `tokens.test.ts` stays green.
2. TDD, pure geometry in `circuitNotes.ts`, against `CircuitMapData` (`points`, `corners[{label,x,y}]` in viewBox units; an anchor's `corner` matches the corner whose `label` is that number):
   - cumulative length along `points` (closed loop) scaled so a lap equals `lap_km × 1000` m;
   - corner distance is the cumulative distance at the point nearest the corner;
   - anchor → distance = corner + `offset_m` (mod lap);
   - control line = S1 line − S1 length; sectors are control→S1, S1→S2, S2→control;
   - zone = anchor (normal grip) → the next corner's distance; returns SVG path strings and marker points.
3. `TyreAllocation`: a C1–C6 scale with the three nominated cells lit in `--f1-tyre-*` top bars and labelled Hard / Medium / Soft; "← Hardest / Softest →"; source line "FIA doc N · <title tail>". States: skeleton while loading; "Pirelli preview not published yet" when `tyres` is null; the unread reason when `tyres_unread` is set.
4. Hero: the tyre block sits in the left column under the circuit name (above Winner / NextSession). Map figure: a `Segmented` "Overtaking | Sectors" in the figure header, shown only when `layout` exists; a computed title ("4 straight-mode zones · overtake detection after T16", "3 sectors · 5.419 km lap", "No straight-mode zones · overtake detection after T18"); `Legend` kit below. Without `layout`, the map renders exactly as today. Below the hero: the zone table (Zone, Opens · normal grip, Opens · low grip, last row Overtake detection/activation; low grip null reads "Closed") and one explanation line about zone ends. Follow `mockup.html`.
5. Loading: one `useSection` fetch for circuit-notes, its own skeletons. It never blocks the hero or the outline. A failed refresh keeps the data, marked stale.
6. Gates: `npm run lint`, `typecheck`, `test:coverage` (100 % per file), `build`; one Playwright spec with mocked API (toggle switches views; tyre scale shows C1/C2/C3). Prettier on changed files only. Delete `frontend/AGENTS.md` if `next dev` writes it.

## Coordinator

Merges both worktree branches into `dev`, runs all gates and the e2e suite, runs `graphify update .`, adds a line to `docs/DECISIONS.md`, commits on dev. No push and no PR: the user owns those.
