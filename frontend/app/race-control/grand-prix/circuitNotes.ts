import type { CircuitMapData } from "@/app/ui/outlinePath";
import type { SectionStatus } from "@/app/ui/section/sectionState";

/** A point in the FIA circuit-map note: its wording, and the corner and distance read from it. */
export interface Anchor {
  text: string;
  /** The corner the point is measured from; null when the note names none, so nothing is drawn. */
  corner: number | null;
  /** Metres after (positive) or before (negative) the corner; 0 for "Exit T16". */
  offset_m: number;
}

export interface NoteSource {
  number: number;
  title: string;
  url: string;
  published_at: string;
}

export interface TyreNotes {
  hard: string;
  medium: string;
  soft: string;
  q3: string | null;
  mandatory_race: string[];
  source: NoteSource;
}

export interface StraightModeZone {
  zone: string;
  normal_grip: Anchor;
  /** Null: the zone is closed in low grip. */
  low_grip: Anchor | null;
}

export interface CircuitLayout {
  lap_km: number;
  /** S1, S2, S3. */
  sectors_km: [number, number, number];
  /** The end of S1 and the end of S2. */
  sector_lines: [Anchor, Anchor];
  speed_trap: Anchor | null;
  straight_mode: StraightModeZone[];
  overtake: { detection: Anchor | null; activation: Anchor | null };
  source: NoteSource;
}

/** `GET /api/race-control/circuit-notes/{year}/{round}`. */
export interface CircuitNotesResponse {
  year: number;
  round: number;
  tyres: TyreNotes | null;
  /** Why a Pirelli preview that exists could not be read. */
  tyres_unread: string | null;
  layout: CircuitLayout | null;
  layout_unread: string | null;
}

/** The map's views: the plain circuit (the default), then the two the FIA note unlocks. */
export type MapView = "circuit" | "overtaking" | "sectors";

/** The views drawn from the FIA note. */
export type LayoutView = Exclude<MapView, "circuit">;

export interface Pt {
  x: number;
  y: number;
}

export interface TrackProfile {
  /** The distance, in metres, at each outline point; one longer than the points, the last being the lap. */
  cum: number[];
  lapM: number;
}

/** Outline units to metres: the outline's own length is scaled so one lap is `lapKm`. */
export function trackProfile(map: CircuitMapData, lapKm: number): TrackProfile {
  const { points } = map;
  const raw = [0];
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    raw.push(raw[i] + Math.hypot(nx - x, ny - y));
  });
  const lapM = lapKm * 1000;
  return { cum: raw.map((d) => (d * lapM) / raw[points.length]), lapM };
}

const wrap = (value: number, lap: number): number => ((value % lap) + lap) % lap;
const round1 = (value: number): number => Math.round(value * 10) / 10;

/** The distance of the outline point nearest the numbered corner; null when the map has no such corner. */
export function cornerDistance(map: CircuitMapData, profile: TrackProfile, corner: number): number | null {
  const found = map.corners.find((c) => c.label === String(corner));
  if (!found) return null;
  let nearest = 0;
  let best = Infinity;
  map.points.forEach(([x, y], i) => {
    const d = Math.hypot(x - found.x, y - found.y);
    if (d < best) {
      best = d;
      nearest = i;
    }
  });
  return profile.cum[nearest];
}

/** Where along the lap an FIA point sits; null when its corner is not named or not on the map. */
export function anchorDistance(map: CircuitMapData, profile: TrackProfile, anchor: Anchor): number | null {
  if (anchor.corner === null) return null;
  const at = cornerDistance(map, profile, anchor.corner);
  return at === null ? null : wrap(at + anchor.offset_m, profile.lapM);
}

/** The outline point at a distance along the lap. */
function pointAt(map: CircuitMapData, profile: TrackProfile, distance: number): Pt {
  const d = wrap(distance, profile.lapM);
  const i = profile.cum.findIndex((c, k) => c <= d && d < profile.cum[k + 1]);
  const [ax, ay] = map.points[i];
  const [bx, by] = map.points[(i + 1) % map.points.length];
  const t = (d - profile.cum[i]) / (profile.cum[i + 1] - profile.cum[i]);
  return { x: round1(ax + (bx - ax) * t), y: round1(ay + (by - ay) * t) };
}

/** An SVG path along the outline from one distance to another, in the direction of travel. */
function pathBetween(map: CircuitMapData, profile: TrackProfile, from: number, to: number): string {
  const end = to <= from ? to + profile.lapM : to;
  const n = map.points.length;
  const between: Pt[] = [];
  for (let k = 0; k < 2 * n; k += 1) {
    const at = profile.cum[k % n] + (k >= n ? profile.lapM : 0);
    if (at > from && at < end) between.push({ x: map.points[k % n][0], y: map.points[k % n][1] });
  }
  const all = [pointAt(map, profile, from), ...between, pointAt(map, profile, end)];
  return all.map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`).join("");
}

/** The first corner past a distance, going round the lap; the lap's first corner a lap on if none is left. */
function nextCornerDistance(map: CircuitMapData, profile: TrackProfile, after: number): number {
  const all = map.corners
    .map((c) => cornerDistance(map, profile, Number(c.label)))
    .filter((d): d is number => d !== null)
    .sort((a, b) => a - b);
  return all.find((d) => d > after) ?? all[0] + profile.lapM;
}

/**
 * The spot a label sits at: a little further out from the middle of the map
 * than the point, kept inside the viewBox so a label never runs off the edge.
 */
function outward(map: CircuitMapData, point: Pt): Pt {
  const dx = point.x - map.width / 2;
  const dy = point.y - map.height / 2;
  const length = Math.hypot(dx, dy);
  const [ux, uy] = length === 0 ? [0, -1] : [dx / length, dy / length];
  const side = Math.max(map.width, map.height);
  const gap = side * 0.06;
  const margin = side * 0.07;
  const keep = (value: number, size: number): number => Math.min(Math.max(value, margin), size - margin);
  return { x: keep(point.x + ux * gap, map.width), y: keep(point.y + uy * gap, map.height) };
}

export interface ZoneShape {
  zone: string;
  path: string;
  start: Pt;
  label: Pt;
}

export interface SectorLine extends Pt {
  label: string;
  at: Pt;
}

export interface SectorShapes {
  /** S1, S2, S3. */
  paths: [string, string, string];
  /** S1 | S2, S2 | S3, then the control line. */
  lines: [SectorLine, SectorLine, SectorLine];
}

export interface OvertakeShapes {
  detection: Pt | null;
  activation: Pt | null;
  label: Pt & { text: string };
}

export interface Overlay {
  zones: ZoneShape[];
  sectors: SectorShapes | null;
  overtake: OvertakeShapes | null;
}

function sectorShapes(map: CircuitMapData, profile: TrackProfile, layout: CircuitLayout): SectorShapes | null {
  const s1 = anchorDistance(map, profile, layout.sector_lines[0]);
  const s2 = anchorDistance(map, profile, layout.sector_lines[1]);
  if (s1 === null || s2 === null) return null;
  const control = wrap(s1 - layout.sectors_km[0] * 1000, profile.lapM);
  const line = (distance: number, label: string): SectorLine => {
    const p = pointAt(map, profile, distance);
    return { ...p, label, at: outward(map, p) };
  };
  return {
    paths: [
      pathBetween(map, profile, control, s1),
      pathBetween(map, profile, s1, s2),
      pathBetween(map, profile, s2, control),
    ],
    lines: [line(s1, "S1 | S2"), line(s2, "S2 | S3"), line(control, "Control line")],
  };
}

function overtakeShapes(map: CircuitMapData, profile: TrackProfile, layout: CircuitLayout): OvertakeShapes | null {
  const place = (anchor: Anchor | null): Pt | null => {
    const d = anchor ? anchorDistance(map, profile, anchor) : null;
    return d === null ? null : pointAt(map, profile, d);
  };
  const detection = place(layout.overtake.detection);
  const activation = place(layout.overtake.activation);
  const first = detection ?? activation;
  if (!first) return null;
  const text = [detection && "OT D", activation && "OT A"].filter(Boolean).join(" · ");
  return { detection, activation, label: { ...outward(map, first), text } };
}

/**
 * Everything the circuit map draws over the track, as SVG paths and points in
 * its viewBox. An FIA point whose corner is not named, or not on the map, is
 * left out; it still shows in the zone table.
 */
export function buildOverlay(map: CircuitMapData, layout: CircuitLayout): Overlay {
  const profile = trackProfile(map, layout.lap_km);
  const zones = layout.straight_mode.flatMap((zone): ZoneShape[] => {
    const start = anchorDistance(map, profile, zone.normal_grip);
    if (start === null) return [];
    const end = nextCornerDistance(map, profile, start);
    const point = pointAt(map, profile, start);
    return [{ zone: zone.zone, path: pathBetween(map, profile, start, end), start: point, label: outward(map, point) }];
  });
  return { zones, sectors: sectorShapes(map, profile, layout), overtake: overtakeShapes(map, profile, layout) };
}

/** "after T16", "before T3", "at T16 exit"; null when no corner is named. */
export function anchorPhrase(anchor: Anchor): string | null {
  if (anchor.corner === null) return null;
  if (anchor.offset_m === 0) return `at T${anchor.corner} exit`;
  return `${anchor.offset_m > 0 ? "after" : "before"} T${anchor.corner}`;
}

/** The map figure's title, computed from the note. */
export function overlayTitle(layout: CircuitLayout, view: LayoutView): string {
  if (view === "sectors") return `3 sectors · ${layout.lap_km.toFixed(3)} km lap`;
  const count = layout.straight_mode.length;
  const zones = count === 0 ? "No straight-mode zones" : `${count} straight-mode zone${count === 1 ? "" : "s"}`;
  const detection = layout.overtake.detection && anchorPhrase(layout.overtake.detection);
  return detection ? `${zones} · overtake detection ${detection}` : zones;
}

/** The plain circuit view's title: "16 corners · 5.419 km lap". */
export function circuitTitle(map: CircuitMapData, layout: CircuitLayout | null): string {
  const corners = `${map.corners.length} corners`;
  return layout ? `${corners} · ${layout.lap_km.toFixed(3)} km lap` : corners;
}

/** Why the overtaking and sectors views are locked; null once the FIA circuit-map note is read. */
export function layoutLock(status: SectionStatus, notes: CircuitNotesResponse | undefined): string | null {
  if (notes?.layout) return null;
  if (status === "pending") return "Reading the FIA circuit map…";
  if (!notes) return "The FIA circuit map could not be loaded. Try again shortly.";
  if (notes.layout_unread) return "This round's FIA circuit map was published but could not be read.";
  return "Unlocks when the FIA publishes this round's circuit map.";
}

export function overlayAriaLabel(name: string, title: string): string {
  return `${name} layout: ${title}`;
}

/** "FIA doc 13 · Pirelli Preview V2": the document's number and the end of its title. */
export function sourceLine(source: NoteSource): string {
  return `FIA doc ${source.number} · ${source.title.split(" - ").at(-1)}`;
}
