import type { ReactElement, ReactNode } from "react";

/** What a page renders inside `InSeason` once the season is known. */
export function inSeason<P>(page: ReactElement, year: number): ReactElement<P> {
  const { children } = page.props as { children: (year: number) => ReactNode };
  return children(year) as ReactElement<P>;
}
