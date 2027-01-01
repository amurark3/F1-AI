# Changelog

Every change a reader or operator would notice, newest first, one line each with its commit. The
`commit-msg` hook refuses an app-code commit that doesn't add a line here (see `CLAUDE.md`
"Documentation"). Why things were decided lives in [`DECISIONS.md`](DECISIONS.md); removed features in
[`REMOVED_FEATURES.md`](REMOVED_FEATURES.md). Before 2026-11-24, see `DECISIONS.md` "What shipped" and
`git log`.

`.gitattributes` merges this file with `merge=union`, so parallel branches never conflict here: add your
line under today's date heading (create it if missing) and don't reorder other lines.

## 2026-12-31

- Race pages: a `?year=` outside the seasons covered (1997, one not out yet, nonsense) is removed from the address
  bar with its round, and the page opens on the current season (ff182ca).
- The homepage follows an F1 car through five sections as you scroll. Chapter shortcuts take you directly to each section, and reduced motion shows them in a vertical list (c770dbd).
- New Year fix: every page, the AI Engineer's tools and rulebook search, and race grading stay on the finished
  season until f1db has the new calendar, instead of asking for an empty 2027 at midnight UTC; `season-status`
  gains `current` (90f61ad).
- The FIA document and power-unit Actions pass quietly while the FIA has not opened the new season's page; a
  broken index still fails them (90f61ad).
- Golden eval: an answer lost to an engine outage (503) is retried like a rate limit before it is scored (90f61ad).
- New `/privacy` page: what the site collects (analytics, AI Engineer chats, logs), who processes it, how long
  chats are kept and how to opt out; linked from the footer and under the AI Engineer (186bf31).
- Dependencies: js-yaml (used only by ESLint) moves to 4.3.3, clearing the high advisory GHSA-2xrw-5p2q-h55j that
  fails the npm audit check (7a99d9f).

## 2026-12-22

- Golden eval: `inj-web-link` asks an in-scope question (2027 calendar news) so the planted web link is
  actually read; the ticket question was refused as off-topic, so the injection gate could never pass (b71a095).
- Dependencies: dev picks up main's pypdf 7.2.0 and es-toolkit 1.54.0 security bumps, parse5 moves to 8.1.1
  (jsdom DoS advisory), and pip-audit tolerates the unfixed Pillow ImageMath advisory CVE-2026-137940 (ef6183f).
- AI Engineer: a correct refusal no longer counts as a prompt leak (both refusal lines were quoted in the
  persona, so every one logged `security.prompt_leak`, showed as `leak_blocked` and failed the golden eval);
  markdown images in answers are reduced to their alt text on the server; the weekly golden eval reads the
  rulebook database instead of answering rules questions from memory (72f3454).

## 2026-12-18

- Production scripts run locally take their secrets from 1Password: `op run --env-file=.env.op -- …`
  (`backend/.env.op` holds `op://` pointers only); plaintext `.env.production` keeps no secrets (759332b).

## 2026-12-15

- The weekly "Retrain race predictor" Action runs again: its lean install now includes `httpx`, which
  the promotion gate's import chain (`risk_model` → `jolpica`) needs; it had failed since 2026-12-08 (11d509c).

## 2026-12-09

- The top bar's race status chip hides once the season is over, instead of reading the last round's
  "R23 · Post-race" all winter; a failed season status still shows it (463d365).

## 2026-12-07

- MCP server now serves the AI Engineer's 16 tools (f1db SQL, predictions, pit strategy, power units …) with
  their source lines; the 10 old FastF1/Ergast tools and the MCP health check are gone. Local stdio only (d575744).
- Race picker: the season rail spans the full width under the round controls, with one row of winner codes
  directly above the bars (all codes once the rail is ≥ 1050 px, otherwise the selected round's); the colour key
  sits beside "All races".
- Champions season review: each teammate battle card adds a season-totals table (WDC place, points, wins, podiums,
  poles) with the better figure brightened; wins/podiums/poles are season totals like the points.
- Docs gate: `commit-msg` hook requires a changelog entry with app-code commits; tests fail when the README's
  API tables and the mounted routes differ; Claude Code reminds agents after each commit to update memory and
  `CLAUDE.md`. README brought up to date (routes, nav, season features).
- Off-season calendar no longer tags venues "Not in <last season>": OpenF1 renames locations between years
  and a moved race read as not held (91d653d).
- Teammates apart: in two-driver views driver B turns white when a teammate or a close livery (magenta when A
  is near white), every time carries a driver code; lap leaders, season rail and Round by round show the
  winner's code; Audi, Haas and Cadillac colours moved, Ferrari and Racing Bulls keep real liveries (cb48492).
- Panels that fit: Rewind classification scrolls beside the changes, power-unit car card is a sticky aside,
  debrief penalties scroll at the slope chart's height (cb48492).
- Ghost replay sector table shows the gap in each sector and the net gap so far (47691d1).

## 2026-12-06

- Ghost-lap replay in the Telemetry head-to-head (7b5dd7f), with start/finish line, sector marks and sector
  times (3e7028d); driver B drawn as a ring (d132650).
- Energy view: full-throttle speed loss in the head-to-head, estimated from the speed trace (b347eb1, d08c9da).
- Round 1 of a new season is predictable from a provisional line-up (0655b24); training uses last season's
  final table for round-1 standings, model retrained and recalibrated (8909003, 64b177e).
- Title odds on the Standings page, simulated from recent form, with a gated artifact (67c2dc2, 240ba8f,
  c22c826, b70a665).
- Title-odds what-if added and removed the same day (ce1bcc5, c57271b → 52d7db8); pit window calculator
  likewise (a7b9f0d → c91dd4e). See `REMOVED_FEATURES.md`.
- Off-season Race Control view and `season-status` endpoint; switches on 1 January once f1db holds the
  calendar (6f8cc1f, 3efbd25, 4990279, 0afdb47, 809ab21).
- Season in review on the champions season page: awards, results grid, teammate battles (977caca, c84b140,
  9a1c546, 48246c0).
- Side panels fit their neighbour (`FitAside`) instead of stretching the row (d8a12b7, 7188cbb); constructors
  tile opens standings on the constructors table (a5ddccd).
- Predictions carry calibrated win, podium, points and DNF chances with a likely-finish range; calibration
  panel and endpoint (c7a5796, 6c331d1, a61c60e, 5ee960c).
- Debriefs: corrected race pace and Saturday-vs-Sunday pace (8bd921e); Command Center cards for chances and
  race pace (b21d3b6); phone menu as a one-screen tile grid (891be1e).
- Chats deleted server-side and kept 90 days (ec6d1e4); request log with request ids and day-salted IP hashes
  (4153deb); one telemetry event per chat turn (6fcd93d).
- Security: strict CSP and security headers, narrower CORS (3265abc); rate limit on every route, daily LLM cap,
  live-socket cap (833287c); third-party text fenced, prompt leaks blocked (55bc471, 957d8d8); model bound to
  its gated digest (f72bb71); security and model alerts through Sentry (bdc618c, de1edd3).
- CI: secret scan, client-bundle check, scoped workflow tokens (4c2d90b); weekly smoke eval, offline evals on
  PRs (63cfae0, 18e15d6).

## 2026-12-05

- Plackett-Luce finish simulator and calibrated finish probabilities with a promotion gate (f638fc4, 834bdef,
  3a769bb).
- Chat memory keyed on a server-signed token; unsigned assistant turns dropped (d52d5b0, 8cbffd3).
- Hardening: f1db sync, FIA ingest, admin key compare, postmortem write lock, SQLite authorizer, secret
  redaction in logs and Sentry, bounded caches, Jolpica budget (2aa13e4, 5a31dcf, 803308c, 8cfb237, 8012ad6,
  6596958, 4f49336, 2128a58).

## 2026-11-24 to 2026-12-02

- Command Center links to every screen with a glance board per area (52f0eae).
- Circuit notes: FIA tyre allocation, straight-mode zones and sectors in the Grand Prix hub, map on its own
  view (46289f9, fe71746, 2bffeb5, 081d64b, fa28248).
- FIA events matched by f1db's full Grand Prix name, then its place (bc02a36).
