"use client";

import Link from "next/link";
import { useCallback, useRef, useState, type KeyboardEvent } from "react";

import { useScrollLock } from "@/app/hooks/useScrollLock";

import BrandLockup from "../BrandLockup";
import { EYEBROW } from "../typography";

import { trapTab } from "./focus";
import { MenuList } from "./MenuList";
import { ariaCurrent, COMMAND_CENTER_LINK, ENGINEER_LINK, NAV_GROUPS, showsRaceStatus } from "./navConfig";
import { RaceStatusChip } from "./RaceStatusChip";
import { WRAP } from "./wrap";

/** The mockups' `.menu-btn`: a hairline box in mono caps. Its counterpart in the menu reads "Close". */
const MENU_BUTTON =
  "rounded border border-rc-line px-3 py-[9px] font-mono text-[11px] font-semibold uppercase leading-none tracking-[0.18em] text-rc-ink-2 transition-colors hover:text-rc-ink";

/** Race Control's full-width tile, above the grouped grids. */
const PRIMARY_TILE =
  "relative block overflow-hidden rounded border px-3 py-3 leading-none transition-colors hover:bg-surface";

/**
 * The top bar below `lg`: a MENU button that opens every section as a
 * full-screen modal menu: Race Control, each group as a two-column grid of
 * tiles, then AI Engineer, so the whole site fits on one phone screen.
 *
 * The menu is a `dialog` that repeats the bar's top row (logo, then "Close"
 * where "Menu" was) and keeps it pinned, so the bar seems to stay put. Focus starts on Close and
 * Tab cycles inside it; Escape or Close shuts it and returns focus to MENU.
 * The page behind it cannot scroll. Choosing a link or any navigation closes
 * it. On data routes it also carries the race status, which the bar has no
 * room for on a phone.
 */
export function MobileNav({ pathname }: { pathname: string }) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Open on the page it was opened on, so navigating anywhere closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  useScrollLock(open);

  const close = useCallback(() => setOpenOn(null), []);
  const closeToTrigger = () => {
    setOpenOn(null);
    triggerRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") closeToTrigger();
    else if (event.key === "Tab" && trapTab(event.currentTarget, event.shiftKey)) event.preventDefault();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpenOn(pathname)}
        className={`${MENU_BUTTON} lg:hidden`}
      >
        Menu
      </button>
      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Site menu"
          className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-background motion-safe:animate-overlay-in"
        >
          {/* A presentation wrapper: it only hears the keys of the controls inside it. */}
          <div role="presentation" onKeyDown={onKeyDown}>
            <div className="sticky top-0 z-10 border-b border-rc-line bg-background">
              <div className={`${WRAP} flex h-15 items-center justify-between gap-4`}>
                <Link href="/" aria-label="F1 AI home" onClick={close} className="shrink-0">
                  <BrandLockup />
                </Link>
                <button type="button" autoFocus onClick={closeToTrigger} className={MENU_BUTTON}>
                  Close
                </button>
              </div>
              <div aria-hidden="true" className="h-0.5 bg-f1-red" />
            </div>
            <nav aria-label="Main" className={`${WRAP} pb-10 pt-5`}>
              {showsRaceStatus(pathname) ? (
                <div className="mb-4 flex">
                  <RaceStatusChip />
                </div>
              ) : null}
              <Link
                href={COMMAND_CENTER_LINK.href}
                aria-current={ariaCurrent(COMMAND_CENTER_LINK, pathname)}
                onClick={close}
                className={`${PRIMARY_TILE} border-rc-line-soft font-display text-xl font-bold uppercase tracking-wide text-rc-ink aria-[current=page]:border-rc-line aria-[current=page]:bg-surface aria-[current=page]:before:absolute aria-[current=page]:before:inset-x-0 aria-[current=page]:before:top-0 aria-[current=page]:before:h-0.5 aria-[current=page]:before:bg-f1-red`}
              >
                {COMMAND_CENTER_LINK.label}
              </Link>
              {NAV_GROUPS.map((group) => (
                <div key={group.id}>
                  <h2 className={`${EYEBROW} mb-2.5 mt-6`}>{group.label}</h2>
                  <MenuList links={group.links} pathname={pathname} onNavigate={close} />
                </div>
              ))}
              <Link
                href={ENGINEER_LINK.href}
                aria-current={ariaCurrent(ENGINEER_LINK, pathname)}
                onClick={close}
                className={`${MENU_BUTTON} mt-7 block py-3.5 text-center text-rc-ink aria-[current=page]:border-f1-red`}
              >
                {ENGINEER_LINK.label}
              </Link>
            </nav>
          </div>
        </div>
      ) : null}
    </>
  );
}
