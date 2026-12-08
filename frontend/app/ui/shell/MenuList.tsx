import Link from "next/link";

import { ariaCurrent, type NavLink } from "./navConfig";

const pad = (n: number) => String(n).padStart(2, "0");

/** A drawer tile: a hairline box; the current one is raised and carries the red rule along its top. */
const TILE =
  "group relative flex h-full flex-col gap-1 overflow-hidden rounded border px-3 pb-3 pt-2.5 transition-colors";
const TILE_TONE = {
  here: "border-rc-line bg-surface before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-f1-red",
  other: "border-rc-line-soft hover:border-rc-line hover:bg-surface",
} as const;

interface MenuListProps {
  links: readonly NavLink[];
  /** The page's path, so its section reads as current. Left out where no screen is current (the 404). */
  pathname?: string;
  /** Number the 404's index rows from this point. The drawer shows tiles with concise descriptions instead. */
  first?: number;
  onNavigate?: () => void;
}

/**
 * The phone menu's two-column grid of tiles, or the 404's numbered index.
 */
export function MenuList({ links, pathname, first, onNavigate }: MenuListProps) {
  const List = first === undefined ? "ul" : "ol";
  return (
    <List className={first === undefined ? "grid grid-cols-2 gap-2" : "border-t border-rc-line"}>
      {links.map((link, i) => {
        const here = pathname === undefined ? undefined : ariaCurrent(link, pathname);
        return (
          <li key={link.href} className={first === undefined ? undefined : "border-b border-rc-line-soft"}>
            <Link
              href={link.href}
              aria-current={here}
              onClick={onNavigate}
              className={
                first === undefined
                  ? `${TILE} ${here ? TILE_TONE.here : TILE_TONE.other}`
                  : "group grid grid-cols-[40px_1fr] items-baseline py-4"
              }
            >
              {first !== undefined && (
                <span className="font-mono text-xs font-semibold text-rc-ink-3">{pad(first + i)}</span>
              )}
              <span
                className={`${first === undefined ? "text-[15px] font-semibold leading-snug" : "font-display text-[28px] font-extrabold uppercase leading-none"} ${here ? "text-rc-ink" : "text-rc-ink-2 group-hover:text-rc-ink"}`}
              >
                {link.label}
              </span>
              {first === undefined && <span className="text-xs leading-snug text-rc-ink-3">{link.description}</span>}
            </Link>
          </li>
        );
      })}
    </List>
  );
}
