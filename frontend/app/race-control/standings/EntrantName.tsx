import { DriverName } from "@/app/ui/names/DriverName";
import { TeamName } from "@/app/ui/names/TeamName";

import type { OddsEntrant, OddsKind } from "./titleOddsModel";

export function EntrantName({ entrant, kind }: { entrant: OddsEntrant; kind: OddsKind }) {
  if (kind === "constructors") return <TeamName name={entrant.name} id={entrant.id} />;
  return (
    <DriverName
      name={entrant.name}
      lastName={entrant.last_name}
      code={entrant.code}
      id={entrant.id}
      variant="codeLast"
    />
  );
}
