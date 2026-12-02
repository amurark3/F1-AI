import Link from "next/link";

import type { ReactNode } from "react";

/** The link at the foot of a panel to the screen that holds its full story: "Full standings →". */
export function PanelExit({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="mt-5 inline-block font-mono text-xs font-semibold uppercase tracking-[0.14em] text-rc-ink hover:underline"
    >
      {children} →
    </Link>
  );
}
