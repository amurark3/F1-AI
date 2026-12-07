import type { ReactNode } from "react";

/**
 * A side panel that never sets its grid row's height. From `lg` it takes the height of its
 * neighbour (the chart, map or table) and scrolls inside; below `lg`, where columns stack, it is
 * capped at 60vh. Put the card chrome (border, padding) in `className`: it goes on the scroll box.
 */
export function FitAside({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className="relative min-h-0">
      <div
        role="region"
        aria-label={label}
        className={`rc-scroll max-h-[60vh] overflow-y-auto focus-visible:-outline-offset-2 lg:absolute lg:inset-0 lg:max-h-none ${className}`}
      >
        {children}
      </div>
    </div>
  );
}
