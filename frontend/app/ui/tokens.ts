/**
 * Design tokens for code that cannot use a CSS class: SVG attributes and
 * Recharts props. Elsewhere use the Tailwind classes that `globals.css`
 * exposes (`text-rc-ink-2`, `bg-f1-red`, `font-display`).
 *
 * Every value mirrors a custom property in `app/globals.css`, and
 * `tokens.test.ts` parses that file so the two cannot drift. Change both
 * together.
 */

/**
 * Redesign palette. Key `ink2` is
 * `--rc-ink-2` in `:root` and `text-rc-ink-2` in Tailwind.
 *
 * Every colour carries a meaning; none is decoration.
 */
export const rc = {
  /** Hero band, and the tile of the B1 logo mark (`app/icon.svg`). */
  hero: "#0b0f18",
  /** Raised surfaces: chart tooltips, popovers. */
  raised: "#121826",
  /** Hairlines and borders on panels and tooltips. */
  line: "#1e2633",
  /** Row dividers in ranked lists and tables: softer than `line`. */
  lineSoft: "#161d28",
  /**
   * Marks with no colour of their own: the context series in a chart that are
   * not the story (the quiet lines of a slope chart, the field around one
   * highlighted bar).
   */
  dim: "#3a4254",
  /** Timing sectors 1, 2 and 3 on the circuit map; no other meaning. */
  sector1: "#3fc6dc",
  sector2: "#e46fc0",
  sector3: "#ff9a4d",
  /** Head-to-head driver B when driver A's livery is close to white; no team wears it. */
  comparison: "#f800b8",
  /** Primary text. */
  ink: "#f0f2f6",
  /** Secondary text. */
  ink2: "#aeb6c6",
  /** Tertiary text: labels, units, captions. Still ≥ 4.5:1 on a panel. */
  ink3: "#7f8797",
  /** Red read as text, and live. Fills and rules use `f1.red`. */
  redText: "#ff4655",
  /** Wins, titles, the leader. */
  gold: "#ffc93c",
  /** Upcoming, info. */
  blue: "#4c8dff",
  /** Positions gained, only. Not the DRS green. */
  gain: "#00d66b",
  /** P2 finishes, only. */
  silver: "#c9ced8",
  /** P3 finishes, only. */
  bronze: "#c98b52",
} as const;

/**
 * The F1 brand red and timing colours (`--f1-*` in `:root`). The timing
 * colours keep their F1 meaning and are never generic series colours.
 */
export const f1 = {
  /** The one brand accent: fills and rules. */
  red: "#e10600",
  /** DRS. */
  drs: "#00ff78",
  /** 2026 straight-mode zones on the circuit map (DRS's replacement). */
  straightMode: "#00ff78",
  /** Fastest overall. */
  sectorBest: "#be3aff",
  /** Personal best. */
  sectorPb: "#00cc00",
  /** No improvement. */
  sectorSlow: "#fff200",
  /** Tyre compounds: data marks on a stint chart, never decoration. */
  tyreSoft: "#e8002d",
  tyreMedium: "#f5c542",
  tyreHard: "#e7e9ee",
  tyreInter: "#00a550",
  tyreWet: "#3671c6",
  /** Pre-2019 compounds that historical data still names. */
  tyreUltrasoft: "#c64bc6",
  tyreHypersoft: "#ff8fa6",
  /** A stint whose compound was never recorded. */
  tyreUnknown: "#4a5261",
} as const;

/** Font stacks, equal to the `--font-*` entries in `@theme inline`. */
export const font = {
  /** Barlow Condensed: page titles and section heads. */
  display: 'var(--font-barlow), "Arial Narrow", sans-serif',
  /** Geist Sans: UI and body. */
  sans: "var(--font-geist-sans)",
  /** Geist Mono: labels and data. */
  mono: "var(--font-geist-mono)",
} as const;
