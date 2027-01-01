import { clamp, smooth, weightedPosition } from "./circuit";
import { LAST } from "./content";
import { draw, type Scene } from "./paintCircuit";

function reveal(section: HTMLElement, diff: number) {
  const distance = Math.abs(diff);
  const opacity = 1 - smooth((distance - 0.14) / 0.3);
  const style = section.style;
  if (!opacity && style.opacity === "0") return;
  const shift = diff * smooth((distance - 0.05) / 0.15);
  style.opacity = String(opacity);
  style.visibility = opacity === 0 ? "hidden" : "visible";
  section.toggleAttribute("inert", opacity < 0.25);
  style.transform = `translate3d(0,${-shift * Math.abs(shift) * 65}%,0) scale(${1 - 0.065 * shift})`;
}

function makeRenderer(track: HTMLElement, scene: Scene, onChapter: (index: number) => void) {
  const sections = track.querySelectorAll("section");
  const ticks = track.querySelectorAll<HTMLElement>("[data-progress]");
  const nav = document.querySelectorAll<HTMLElement>("#home-header [data-jump]");
  const header = document.getElementById("home-header");
  let active = -1;
  let run = 0;
  let previous = -1;
  function render(intro = 1) {
    const y = window.scrollY;
    header?.toggleAttribute("data-over", y > run + 10);
    const position = weightedPosition(clamp(y / run) * LAST);
    if (previous === position && intro === 1) return;
    previous = intro === 1 ? position : -1;
    draw(scene, position, intro);
    sections.forEach((section, i) => {
      reveal(section, position - i);
      const style = ticks[i].style;
      const fill = `${clamp(position - i + 1) * 100}%`;
      if (style.getPropertyValue("--fill") !== fill) style.setProperty("--fill", fill);
    });
    if (active !== Math.round(position)) {
      active = Math.round(position);
      for (const el of nav) {
        if (Number(el.dataset.jump) === active) el.setAttribute("aria-current", "location");
        else el.removeAttribute("aria-current");
      }
      onChapter(active);
    }
  }
  function resize() {
    const stage = track.firstElementChild!;
    const width = stage.clientWidth,
      height = stage.clientHeight;
    if (scene.width === width && scene.height === height) return;
    const ratio = Math.min(window.devicePixelRatio, 1.25, Math.sqrt(420000 / (width * height)));
    const { canvas } = scene.ctx;
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    Object.assign(scene, { width, height, compact: width <= 850 || width <= height });
    run = track.offsetHeight - height;
    previous = -1;
    render();
  }
  function reset() {
    for (const section of sections) {
      section.removeAttribute("style");
      section.removeAttribute("inert");
    }
    for (const el of nav) el.removeAttribute("aria-current");
    header?.removeAttribute("data-over");
  }
  return { resize, render, reset };
}

function animate(track: HTMLElement, ctx: CanvasRenderingContext2D, onChapter: (index: number) => void) {
  const [road, ride] = track.querySelectorAll("img");
  const shade = track.querySelector<HTMLElement>("[data-shade]")!;
  const scene = { ctx, road, ride, shade, width: 0, height: 0, compact: false };
  const { render, resize, reset } = makeRenderer(track, scene, onChapter);
  track.setAttribute("data-motion", "");
  resize();
  const started = performance.now();
  let frame = 0;
  function enter(t: number) {
    const progress = clamp((t - started) / 1050);
    render(1 - (1 - progress) ** 4);
    if (progress < 1) frame = requestAnimationFrame(enter);
  }
  if (window.scrollY === 0) {
    render(0);
    frame = requestAnimationFrame(enter);
  }
  // A gesture takes over immediately, even during the launch animation.
  function scroll() {
    cancelAnimationFrame(frame);
    render();
  }
  window.addEventListener("scroll", scroll, { passive: true });
  window.addEventListener("resize", resize);
  return () => {
    window.removeEventListener("scroll", scroll);
    window.removeEventListener("resize", resize);
    cancelAnimationFrame(frame);
    track.removeAttribute("data-motion");
    ride.removeAttribute("style");
    reset();
  };
}

/** Keep all chapters in document flow if motion is disabled or canvas is unavailable. */
export function mountCircuit(track: HTMLElement, onChapter: (index: number) => void) {
  if (!window.matchMedia) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce), (max-height: 519px)");
  let cleanup: (() => void) | undefined;
  function sync() {
    cleanup?.();
    const ctx = !reduced.matches && track.querySelector("canvas")!.getContext("2d");
    cleanup = ctx ? animate(track, ctx, onChapter) : undefined;
  }
  sync();
  reduced.addEventListener("change", sync);
  return () => {
    reduced.removeEventListener("change", sync);
    cleanup?.();
  };
}
