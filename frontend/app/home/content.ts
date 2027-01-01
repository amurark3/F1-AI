import { COMMAND_CENTER_LINK, ENGINEER_LINK, NAV_GROUPS } from "@/app/ui/shell/navConfig";

export const CHAPTERS = [
  "Starting grid",
  COMMAND_CENTER_LINK.label,
  ...NAV_GROUPS.map((group) => group.label),
  ENGINEER_LINK.label,
];
export const LAST = CHAPTERS.length - 1;

export function jumpTo(index: number) {
  const track = document.getElementById("home-circuit")!;
  if (track.hasAttribute("data-motion")) {
    const run = track.offsetHeight - track.firstElementChild!.clientHeight;
    window.scrollTo({ top: (run * index) / LAST, behavior: "smooth" });
  } else {
    track.querySelectorAll("section")[index].scrollIntoView({ block: "start" });
  }
}
