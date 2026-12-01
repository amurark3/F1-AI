import { EYEBROW } from "@/app/ui/typography";

import { sourceLine, type CircuitNotesResponse, type TyreNotes } from "./circuitNotes";
import { compoundColor } from "./tyreCompounds";

/** Pirelli's range, hardest to softest. */
const RANGE = ["C1", "C2", "C3", "C4", "C5", "C6"] as const;

interface Nominated {
  compound: "Hard" | "Medium" | "Soft";
  color: string;
}

/** C-number → how the weekend uses it. */
function nominations(tyres: TyreNotes): Map<string, Nominated> {
  return new Map<string, Nominated>([
    [tyres.hard, { compound: "Hard", color: compoundColor("HARD") }],
    [tyres.medium, { compound: "Medium", color: compoundColor("MEDIUM") }],
    [tyres.soft, { compound: "Soft", color: compoundColor("SOFT") }],
  ]);
}

function Scale({ tyres }: { tyres: TyreNotes }) {
  const used = nominations(tyres);
  const name = `Pirelli range C1 to C6; this weekend runs ${tyres.hard} hard, ${tyres.medium} medium, ${tyres.soft} soft`;
  return (
    <div>
      <div role="img" aria-label={name} className="grid grid-cols-6 gap-1">
        {RANGE.map((c) => {
          const on = used.get(c);
          return (
            <div
              key={c}
              data-nominated={on ? "true" : undefined}
              className={`relative flex h-14 flex-col justify-between rounded-sm border px-2 py-[7px] font-mono ${
                on ? "border-transparent bg-rc-raised" : "border-rc-line bg-(--surface)"
              }`}
            >
              {on && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-1 rounded-t-sm"
                  style={{ backgroundColor: on.color }}
                />
              )}
              <span className={on ? "text-sm font-semibold text-rc-ink" : "text-xs font-semibold text-rc-ink-3"}>
                {c}
              </span>
              {on && <span className="text-[10px] uppercase tracking-[0.14em] text-rc-ink">{on.compound}</span>}
            </div>
          );
        })}
      </div>
      <p
        aria-hidden="true"
        className="mt-1.5 flex justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-rc-ink-3"
      >
        <span>← Hardest</span>
        <span>Softest →</span>
      </p>
    </div>
  );
}

/**
 * The weekend's three Pirelli slicks on the C1-C6 range, so the reader sees
 * where the allocation sits. Says so when the preview is not published, and
 * why when it is published but could not be read: it never guesses.
 */
export function TyreAllocation({ notes }: { notes: CircuitNotesResponse }) {
  const { tyres, tyres_unread } = notes;
  return (
    <div className="flex flex-col gap-3.5">
      <p className={EYEBROW}>Pirelli allocation</p>
      {tyres ? (
        <>
          <Scale tyres={tyres} />
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-rc-ink-3">{sourceLine(tyres.source)}</p>
        </>
      ) : (
        <p className="rounded-md border border-dashed border-rc-line p-4 text-sm text-rc-ink-2">
          {tyres_unread ?? "Pirelli preview not published yet"}
        </p>
      )}
    </div>
  );
}
