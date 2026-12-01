import { CIRCUIT_TRACK, circuitLabelSizing, type CircuitMapData } from "@/app/ui/outlinePath";
import { f1, font, rc } from "@/app/ui/tokens";

import type { LayoutView, Overlay, Pt } from "./circuitNotes";

const SECTOR_COLORS = [rc.sector1, rc.sector2, rc.sector3] as const;
const SECTOR_NAMES = ["S1", "S2", "S3"] as const;

/** A label with a halo in the hero band's colour, so it reads over the track. */
function HaloText({ at, size, fill, children }: { at: Pt; size: number; fill: string; children: string }) {
  return (
    <text
      x={at.x}
      y={at.y}
      fontFamily={font.mono}
      fontWeight={600}
      fontSize={size}
      textAnchor="middle"
      dominantBaseline="central"
      fill={fill}
      stroke={rc.hero}
      strokeWidth={size * 0.3}
      strokeLinejoin="round"
      paintOrder="stroke"
    >
      {children}
    </text>
  );
}

function Zones({ overlay, size }: { overlay: Overlay; size: number }) {
  const width = size * 2.6;
  const height = size * 1.6;
  return (
    <>
      {overlay.zones.map((zone) => (
        <g key={zone.zone}>
          <path
            d={zone.path}
            fill="none"
            stroke={f1.straightMode}
            strokeWidth={CIRCUIT_TRACK.band}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line
            x1={zone.start.x}
            y1={zone.start.y}
            x2={zone.label.x}
            y2={zone.label.y}
            stroke={rc.ink3}
            strokeWidth={2}
          />
          <rect
            x={zone.label.x - width / 2}
            y={zone.label.y - height / 2}
            width={width}
            height={height}
            rx={size * 0.25}
            fill={rc.raised}
            stroke={f1.straightMode}
            strokeWidth={2}
          />
          <text
            x={zone.label.x}
            y={zone.label.y}
            fontFamily={font.mono}
            fontWeight={600}
            fontSize={size}
            textAnchor="middle"
            dominantBaseline="central"
            fill={rc.ink}
          >
            {zone.zone}
          </text>
        </g>
      ))}
    </>
  );
}

/** Detection is a ring, activation a diamond: shape, not colour, tells them apart. */
function OvertakeMarks({ overlay, size }: { overlay: Overlay; size: number }) {
  const mark = overlay.overtake;
  if (!mark) return null;
  const half = size * 0.3;
  return (
    <>
      {mark.detection && (
        <circle
          cx={mark.detection.x}
          cy={mark.detection.y}
          r={size * 0.4}
          fill={rc.hero}
          stroke={rc.ink}
          strokeWidth={3}
        />
      )}
      {mark.activation && (
        <rect
          x={mark.activation.x - half}
          y={mark.activation.y - half}
          width={half * 2}
          height={half * 2}
          fill={rc.ink}
          transform={`rotate(45 ${mark.activation.x} ${mark.activation.y})`}
        />
      )}
      <HaloText at={mark.label} size={size * 0.9} fill={rc.ink}>
        {mark.label.text}
      </HaloText>
    </>
  );
}

function Sectors({ overlay, size }: { overlay: Overlay; size: number }) {
  const sectors = overlay.sectors;
  if (!sectors) return null;
  return (
    <>
      {sectors.paths.map((path, i) => (
        <path
          key={SECTOR_NAMES[i]}
          d={path}
          fill="none"
          stroke={SECTOR_COLORS[i]}
          strokeWidth={CIRCUIT_TRACK.band}
          strokeLinejoin="round"
          data-sector={SECTOR_NAMES[i]}
        />
      ))}
      {sectors.lines.map((line) => (
        <g key={line.label}>
          <circle cx={line.x} cy={line.y} r={size * 0.35} fill={rc.hero} stroke={rc.ink} strokeWidth={2.5} />
          <HaloText at={line.at} size={size * 0.9} fill={rc.ink2}>
            {line.label}
          </HaloText>
        </g>
      ))}
    </>
  );
}

/**
 * The marks drawn over a dimmed track (`CircuitMap`'s `overlay`): straight-mode
 * zones with their A1… labels and the overtake points, or the three timing
 * sectors. Zone and sector names and marker shapes carry the meaning, so
 * colour is never the only signal.
 */
export function CircuitOverlay({ map, overlay, view }: { map: CircuitMapData; overlay: Overlay; view: LayoutView }) {
  const { fontSize } = circuitLabelSizing(map);
  return view === "overtaking" ? (
    <g>
      <Zones overlay={overlay} size={fontSize} />
      <OvertakeMarks overlay={overlay} size={fontSize} />
    </g>
  ) : (
    <g>
      <Sectors overlay={overlay} size={fontSize} />
    </g>
  );
}
