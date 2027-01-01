"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { readRaceYear } from "./raceUrl";

/**
 * Takes a `?year=` the race views do not cover (1997, a season not out yet, "abc")
 * out of the address bar. The round and the rest belonged to that year, so the
 * whole query goes and the page opens on the current season.
 */
export function useValidRaceYear(currentYear: number): void {
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const invalid = search.has("year") && readRaceYear(new URLSearchParams(search.toString()), currentYear) === null;

  useEffect(() => {
    if (invalid) router.replace(pathname, { scroll: false });
  }, [invalid, pathname, router]);
}
