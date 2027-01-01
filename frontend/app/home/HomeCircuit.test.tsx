import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import HomePage from "../page";

import { HomeHeader } from "./HomeHeader";

function setup() {
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => media);
  vi.stubGlobal(
    "Path2D",
    class {
      lineTo = vi.fn();
    },
  );
  let tick: FrameRequestCallback;
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => {
    tick = f;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const scrollTo = vi.fn();
  vi.stubGlobal("scrollTo", scrollTo);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1366);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(7040);
  const gradient = { addColorStop: vi.fn() };
  const ctx = {
    canvas: document.createElement("canvas"),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    save: vi.fn(),
    restore: vi.fn(),
    clearRect: vi.fn(),
    setTransform: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    setLineDash: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    bezierCurveTo: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  return { media, ctx, scrollTo, frame: (time: number) => act(() => tick(time)) };
}
function scrollToChapter(i: number) {
  vi.stubGlobal("scrollY", 1248 * i);
  fireEvent.scroll(window);
}
function show() {
  return render(
    <>
      <HomeHeader>{null}</HomeHeader>
      <HomePage />
    </>,
  );
}
afterEach(() => vi.unstubAllGlobals());
describe("Home circuit", () => {
  it("follows the native scroll position both ways and stops drawing on teardown", () => {
    const { ctx, frame, media, scrollTo } = setup();
    const view = show();
    const track = document.getElementById("home-circuit")!;
    const car = track.querySelectorAll("img")[1];
    expect(track).toHaveAttribute("data-motion");
    const entry = car.style.transform;
    frame(performance.now() + 500);
    frame(performance.now() + 1100);
    expect(car.style.transform).not.toBe(entry);
    expect(car.style.transform).toContain("rotate(-90deg)");
    const chapters = within(screen.getByRole("navigation", { name: "Chapters" }));
    fireEvent.click(screen.getByRole("button", { name: "Scroll to explore" }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 1248, behavior: "smooth" });
    fireEvent.click(screen.getByRole("button", { name: "Explore Race Control" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask the AI Engineer" }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 6240, behavior: "smooth" });
    scrollToChapter(0.43);
    const hero = track.querySelector("section")!;
    expect(hero.style.visibility).toBe("visible");
    expect(hero).toHaveAttribute("inert");
    scrollToChapter(1);
    expect(hero.style.visibility).toBe("hidden");
    const corner = car.style.transform;
    expect(chapters.getByRole("button", { name: "Race Control" })).toHaveAttribute("aria-current", "location");
    scrollToChapter(2);
    expect(ctx.bezierCurveTo).toHaveBeenCalled();
    scrollToChapter(1);
    expect(car.style.transform).toBe(corner);
    fireEvent.resize(window);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(390);
    fireEvent.resize(window);
    scrollToChapter(3);
    fireEvent.click(chapters.getByRole("button", { name: "Reference" }));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 4992, behavior: "smooth" });
    scrollToChapter(4);
    scrollToChapter(5);
    fireEvent.click(screen.getByRole("button", { name: /Back to the grid/ }));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: "smooth" });
    scrollToChapter(6);
    expect(screen.getByRole("banner")).toHaveAttribute("data-over");
    media.matches = true;
    act(() => {
      media.dispatchEvent(new Event("change"));
    });
    expect(track).not.toHaveAttribute("data-motion");
    expect(hero).not.toHaveAttribute("inert");
    expect(screen.getAllByRole("region")).toHaveLength(6);
    media.matches = false;
    act(() => {
      media.dispatchEvent(new Event("change"));
    });
    expect(car.style.transform).toContain("rotate(90deg)");
    view.unmount();
    ctx.clearRect.mockClear();
    scrollToChapter(1);
    expect(ctx.clearRect).not.toHaveBeenCalled();
  });
  it("uses normal sections when motion is reduced and closes the chapter menu", () => {
    const { media } = setup();
    media.matches = true;
    show();
    const bar = within(screen.getByRole("banner"));
    const trigger = bar.getByRole("button", { name: "Menu" });
    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    const sections = screen.getAllByRole("region");
    const scrollSpies = sections.map(() => vi.fn());
    for (const [index, section] of sections.entries()) section.scrollIntoView = scrollSpies[index];
    fireEvent.click(trigger);
    fireEvent.click(bar.getByRole("button", { name: "Season" }));
    expect(scrollSpies[3]).toHaveBeenCalled();
    fireEvent.click(bar.getByRole("button", { name: "AI Engineer" }));
    expect(scrollSpies[5]).toHaveBeenCalled();
    fireEvent.click(bar.getByRole("link", { name: "F1 AI home" }), { ctrlKey: true });
    expect(scrollSpies[0]).toHaveBeenCalled();
  });
});
