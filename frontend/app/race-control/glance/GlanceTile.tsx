import Link from "next/link";

import { EYEBROW } from "@/app/ui/typography";

import type { ReactNode } from "react";

/** The shared arrow of a glance link; it steps right when the link is hovered. */
export function GlanceArrow() {
  return (
    <span
      aria-hidden="true"
      className="shrink-0 font-mono text-sm text-rc-ink-3 transition-transform duration-150 group-hover:translate-x-[3px] group-hover:text-rc-ink motion-reduce:transition-none"
    >
      →
    </span>
  );
}

interface FigureProps {
  value: ReactNode;
  unit?: string;
  /** Gold for a title or the leader, the colour's one meaning. */
  gold?: boolean;
  className?: string;
}

/** A tile's lead number, with a small unit after it. */
export function GlanceFigure({ value, unit, gold = false, className = "text-[48px]" }: FigureProps) {
  return (
    <span
      className={`mt-3.5 block font-display font-extrabold leading-none tabular-nums ${gold ? "text-rc-gold" : "text-rc-ink"} ${className}`}
    >
      {value}
      {unit ? <span className="ml-1 text-[18px] font-bold text-rc-ink-3">{unit}</span> : null}
    </span>
  );
}

export interface GlanceTileProps {
  href: string;
  eyebrow: string;
  title: ReactNode;
  /** A lead number above the title (`GlanceFigure`); the title then reads smaller. */
  figure?: ReactNode;
  /** One line read from the screen's own data, or what the screen holds while that loads. */
  children?: ReactNode;
  className?: string;
}

/** One screen of the app as a tile: where it is, its name, and a figure from its data. */
export function GlanceTile({ href, eyebrow, title, figure, children, className = "" }: GlanceTileProps) {
  return (
    <Link
      href={href}
      className={`group flex min-h-[150px] min-w-0 flex-col rounded-md border border-rc-line bg-(--surface) px-5 py-[18px] transition-colors duration-150 hover:border-rc-dim hover:bg-rc-raised motion-reduce:transition-none ${className}`}
    >
      <span className={EYEBROW}>{eyebrow}</span>
      {figure}
      <span
        className={`mt-2.5 flex items-baseline justify-between gap-3 font-display font-extrabold uppercase leading-none text-rc-ink ${figure ? "text-lg" : "text-[26px]"}`}
      >
        <span className="min-w-0">{title}</span>
        <GlanceArrow />
      </span>
      {children != null && (
        <span className="mt-auto block pt-4 text-[13px] leading-snug text-rc-ink-2">{children}</span>
      )}
    </Link>
  );
}
