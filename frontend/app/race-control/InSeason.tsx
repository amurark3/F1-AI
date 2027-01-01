import { Suspense, use, type ReactNode } from "react";

import { SectionSkeleton } from "@/app/ui/section/Section";

interface InSeasonProps {
  /** `currentSeason()`, called by the page: a promise made here would be new on every render. */
  year: Promise<number>;
  children: (year: number) => ReactNode;
}

function Resolved({ year, children }: InSeasonProps) {
  return children(use(year));
}

/** Renders a page's sections for the season the site is on, behind its own boundary so the page awaits nothing. */
export function InSeason({ year, children }: InSeasonProps) {
  return (
    <Suspense
      fallback={
        <div aria-busy="true">
          <SectionSkeleton className="h-[460px]" />
        </div>
      }
    >
      <Resolved year={year}>{children}</Resolved>
    </Suspense>
  );
}
