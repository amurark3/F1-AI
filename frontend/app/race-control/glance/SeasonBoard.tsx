"use client";

import { standingsLabel } from "@/app/lib/standingsFreshness";
import { DriverName } from "@/app/ui/names/DriverName";
import { SEASON } from "@/app/ui/shell/navConfig";

import { kpis } from "../power-units/seasonModel";
import { usePowerUnits } from "../power-units/usePowerUnits";
import { useTeams } from "../standings/useStandingsSections";
import { formatPoints } from "../weekend/weekendModel";

import { constructorsFigure, driversFigure, mostEngines } from "./glanceModel";
import { GlanceFigure, GlanceTile } from "./GlanceTile";

import type { OverviewShell } from "../components/CommandCenterPanels";

const [STANDINGS, TEAMS, POWER_UNITS] = SEASON.links;

function DriversTile({ shell }: { shell: OverviewShell | undefined }) {
  const figure = driversFigure(shell?.stakes);
  const asOf = standingsLabel(shell?.stakes);
  if (!figure) {
    return (
      <GlanceTile href={STANDINGS.href} eyebrow="Season · Drivers' standings" title="Standings">
        {STANDINGS.description}
      </GlanceTile>
    );
  }
  const leader = <DriverName name={figure.leader.name} code={figure.leader.code} variant="last" />;
  return (
    <GlanceTile
      href={STANDINGS.href}
      eyebrow="Season · Drivers' standings"
      figure={<GlanceFigure value={formatPoints(figure.points)} unit="pts" gold />}
      title={
        <>
          {leader}
          {figure.decided ? ", champion" : " leads"}
        </>
      }
    >
      {figure.rival && (
        <>
          <DriverName name={figure.rival.name} code={figure.rival.code} variant="last" /> P2 on{" "}
          {formatPoints(figure.rival.points)}
        </>
      )}
      {figure.rival && asOf ? " · " : ""}
      {asOf}
    </GlanceTile>
  );
}

function ConstructorsTile({ shell }: { shell: OverviewShell | undefined }) {
  const figure = constructorsFigure(shell?.stakes);
  return (
    <GlanceTile
      href={`${STANDINGS.href}?table=constructors`}
      eyebrow="Season · Constructors"
      figure={figure ? <GlanceFigure value={formatPoints(figure.points)} unit="pts" /> : undefined}
      title={figure ? `${figure.leader}${figure.decided ? ", champions" : " lead"}` : "Constructors"}
    >
      {figure ? figure.sub : "Every team's points and who can still win"}
    </GlanceTile>
  );
}

function TeamsTile({ year }: { year: number }) {
  const { data } = useTeams(year, null);
  const teams = data?.teams.length ?? 0;
  return (
    <GlanceTile
      href={TEAMS.href}
      eyebrow="Season · Teams & drivers"
      figure={teams > 0 ? <GlanceFigure value={teams} unit="teams" /> : undefined}
      title="Line-ups"
    >
      {data?.drivers?.length ? `${data.drivers.length} drivers in the standings` : TEAMS.description}
    </GlanceTile>
  );
}

function PowerUnitsTile({ year }: { year: number }) {
  const { data } = usePowerUnits(year, null);
  if (!data?.available) {
    return (
      <GlanceTile href={POWER_UNITS.href} eyebrow="Season · Power units" title="Power units">
        {POWER_UNITS.description}
      </GlanceTile>
    );
  }
  const engines = kpis(data)[1];
  const most = mostEngines(data);
  return (
    <GlanceTile
      href={POWER_UNITS.href}
      eyebrow="Season · Power units"
      figure={<GlanceFigure value={engines.value} unit={engines.unit} />}
      title={engines.label}
    >
      {engines.sub.charAt(0).toUpperCase() + engines.sub.slice(1)}
      {most && (
        <>
          {" · most: "}
          <DriverName name={most.driver.name} code={most.driver.code} variant="last" />, {most.used} fitted
        </>
      )}
    </GlanceTile>
  );
}

export interface SeasonBoardProps {
  year: number;
  /** The overview's shell segment, once it lands: the standings and the stakes. */
  shell: OverviewShell | undefined;
}

/** The season's screens, each led by its headline number. */
export function SeasonBoard({ year, shell }: SeasonBoardProps) {
  return (
    <section aria-label="The season" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0">
      <DriversTile shell={shell} />
      <ConstructorsTile shell={shell} />
      <TeamsTile year={year} />
      <PowerUnitsTile year={year} />
    </section>
  );
}
