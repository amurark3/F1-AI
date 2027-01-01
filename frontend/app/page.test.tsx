import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import HomePage from "./page";
import { NAV_GROUPS, NAV_LINKS } from "./ui/shell/navConfig";

/** Every screen the site's navigation names: the homepage's links must land on these. */
const NAV_HREFS = NAV_LINKS.map((link) => link.href);

/** The text a reader gets: the page without the parts hidden from assistive tech (index numerals, motifs). */
function readableText(container: HTMLElement): string {
  const copy = container.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove());
  return copy.textContent;
}

describe("HomePage", () => {
  it("names the product in the hero, with a way into Race Control and one to the AI Engineer", () => {
    render(<HomePage />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Your AI\s*Race Engineer$/);
    expect(screen.getByRole("link", { name: /^Enter Race Control/ })).toHaveAttribute("href", "/race-control");
    expect(screen.getByRole("link", { name: /^Ask the AI Engineer/ })).toHaveAttribute(
      "href",
      "/race-control/engineer",
    );
  });

  it("keeps the five chapters and every tool in navigation order", () => {
    render(<HomePage />);

    expect(
      screen
        .getAllByRole("region")
        .slice(1)
        .map((section) => section.getAttribute("aria-label")),
    ).toEqual(["Race Control", "Races", "Season", "Reference", "AI Engineer"]);
    for (const group of NAV_GROUPS) {
      const section = screen.getByRole("region", { name: group.label });
      expect(
        within(section)
          .getAllByRole("heading", { level: 3 })
          .map((heading) => heading.textContent),
      ).toEqual(group.links.map((link) => link.label));
      expect(
        within(section)
          .getAllByRole("link")
          .map((link) => link.getAttribute("href")),
      ).toEqual(group.links.map((link) => link.href));
    }
  });

  it("links only to screens in the site's navigation, and to every one of them", () => {
    render(<HomePage />);

    const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(hrefs.filter((href) => href == null || !NAV_HREFS.includes(href))).toEqual([]);
    expect(new Set(hrefs)).toEqual(new Set(NAV_HREFS));
  });

  it("offers an example question and routes to the engineer and Race Control", () => {
    render(<HomePage />);

    const raceControl = within(screen.getByRole("region", { name: "Race Control" }));
    const engineer = within(screen.getByRole("region", { name: "AI Engineer" }));
    expect(raceControl.getByRole("link")).toHaveAttribute("href", "/race-control");
    expect(engineer.getByRole("link")).toHaveAttribute("href", "/race-control/engineer");

    expect(engineer.getByText(/Why do teams pit under a safety car/)).toBeInTheDocument();
  });

  it("renders synchronously and fetches nothing, so the route is static", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const element = HomePage();
    expect(element).not.toBeInstanceOf(Promise);
    render(element);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows no live or baked-in data: the only figures are fixed facts", () => {
    const { container } = render(<HomePage />);

    // "Formula 1", titles "since 1950" never go stale.
    expect(new Set(readableText(container).match(/\d+/g))).toEqual(new Set(["1", "1950"]));
  });

  it("leaves the decorative circuit and car out of the accessibility tree", () => {
    const { container } = render(<HomePage />);
    const art = container.querySelectorAll("img,canvas");
    expect(art).toHaveLength(3);
    for (const node of art) expect(node).toHaveAttribute("aria-hidden", "true");
  });
});
