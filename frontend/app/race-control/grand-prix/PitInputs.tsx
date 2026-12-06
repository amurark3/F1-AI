import { Segmented } from "@/app/ui/Segmented";

import { COMPOUNDS, type Scenario } from "./pitWindowScenario";

import type { MissingInput } from "./pitWindowModel";
import type { DriverStanding } from "./predictionModel";
import type { ReactNode } from "react";

const FIELD = "rounded-[10px] border border-rc-line bg-(--rc-hero) px-3 py-2.5";
const LABEL = "block font-mono text-[10px] font-semibold uppercase leading-none tracking-[0.16em] text-rc-ink-3";
const CONTROL =
  "mt-2 w-full rounded-sm border border-rc-line bg-(--surface) px-2 py-1.5 font-mono text-sm text-rc-ink tabular-nums";

interface Change {
  onChange: (patch: Partial<Scenario>) => void;
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className={FIELD}>
      <label htmlFor={htmlFor} className={LABEL}>
        {label}
      </label>
      {children}
    </div>
  );
}

function NumberField({
  id,
  label,
  value,
  step = 1,
  onText,
}: {
  id: string;
  label: string;
  value: string;
  step?: number;
  onText: (text: string) => void;
}) {
  return (
    <Field label={label} htmlFor={id}>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        value={value}
        onChange={(event) => onText(event.currentTarget.value)}
        className={CONTROL}
      />
    </Field>
  );
}

function DriverField({
  id,
  label,
  value,
  drivers,
  onPick,
}: {
  id: string;
  label: string;
  value: string;
  drivers: DriverStanding[];
  onPick: (code: string) => void;
}) {
  return (
    <Field label={label} htmlFor={id}>
      <select id={id} value={value} onChange={(event) => onPick(event.currentTarget.value)} className={CONTROL}>
        {drivers.map((driver) => (
          <option key={driver.code} value={driver.code}>
            {driver.code} · {driver.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

function CompoundField({ label, value, onPick }: { label: string; value: string; onPick: (compound: string) => void }) {
  return (
    <div className={FIELD}>
      <p className={LABEL}>{label}</p>
      <Segmented
        label={label}
        value={value}
        onChange={onPick}
        options={COMPOUNDS.map((compound) => ({ value: compound, label: compound.charAt(0) }))}
        className="mt-2"
      />
    </div>
  );
}

/** Who and what is being compared: the two cars, the gap, and how worn each car's tyres are. */
export function CarInputs({ scenario, drivers, onChange }: Change & { scenario: Scenario; drivers: DriverStanding[] }) {
  return (
    <div className="mb-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
      <DriverField
        id="pit-car"
        label="Car"
        value={scenario.car}
        drivers={drivers}
        onPick={(car) => onChange({ car })}
      />
      <DriverField
        id="pit-rival"
        label="Rival"
        value={scenario.rival}
        drivers={drivers}
        onPick={(rival) => onChange({ rival })}
      />
      <NumberField id="pit-lap" label="Lap now" value={scenario.lapNow} onText={(lapNow) => onChange({ lapNow })} />
      <NumberField
        id="pit-gap"
        label="Gap behind rival (s)"
        step={0.1}
        value={scenario.gapToRival}
        onText={(gapToRival) => onChange({ gapToRival })}
      />
      <NumberField
        id="pit-car-age"
        label="Car tyre age (laps)"
        value={scenario.carAge}
        onText={(carAge) => onChange({ carAge })}
      />
      <NumberField
        id="pit-rival-age"
        label="Rival tyre age (laps)"
        value={scenario.rivalAge}
        onText={(rivalAge) => onChange({ rivalAge })}
      />
      <NumberField
        id="pit-rival-stop"
        label="Rival stops on lap"
        value={scenario.rivalStopLap}
        onText={(rivalStopLap) => onChange({ rivalStopLap })}
      />
    </div>
  );
}

/** The tyre each car is on, and the set both fit at their stop. */
export function CompoundInputs({ scenario, onChange }: Change & { scenario: Scenario }) {
  return (
    <div className="mb-3 grid gap-2.5 sm:grid-cols-3">
      <CompoundField label="Car on" value={scenario.carCompound} onPick={(carCompound) => onChange({ carCompound })} />
      <CompoundField
        label="Rival on"
        value={scenario.rivalCompound}
        onPick={(rivalCompound) => onChange({ rivalCompound })}
      />
      <CompoundField
        label="Both fit"
        value={scenario.newCompound}
        onPick={(newCompound) => onChange({ newCompound })}
      />
    </div>
  );
}

/**
 * A number the data could not give, asked for by name. The reason the
 * backend gave sits above the fields, and nothing is drawn until they are filled.
 */
export function ManualInputs({
  missing,
  unread,
  scenario,
  onChange,
}: Change & { missing: MissingInput[]; unread: string | null; scenario: Scenario }) {
  if (missing.length === 0) return null;
  return (
    <div className="mb-3 rounded-[10px] border border-dashed border-rc-line p-3">
      <p className="text-sm text-rc-ink-2">
        {unread ? `${unread}. ` : ""}Not enough data to read{" "}
        {missing.map((item) => item.label.toLowerCase()).join(", ")}. Type {missing.length === 1 ? "it" : "them"} in to
        draw the window.
      </p>
      <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
        {missing.map((item) => (
          <NumberField
            key={item.key}
            id={`pit-manual-${item.key}`}
            label={item.label}
            step={0.001}
            value={scenario.manual[item.key] ?? ""}
            onText={(text) => onChange({ manual: { ...scenario.manual, [item.key]: text } })}
          />
        ))}
      </div>
    </div>
  );
}
