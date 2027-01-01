import { camera, clamp, curve, point, pulse, rad, smooth } from "./circuit";

export interface Scene {
  ctx: CanvasRenderingContext2D;
  road: HTMLImageElement;
  ride: HTMLImageElement;
  shade: HTMLElement;
  width: number;
  height: number;
  compact: boolean;
}
function world(scene: Scene, d: number, scale: number, studio: number) {
  const { ctx } = scene;
  // Draw the near section of the trajectory as a luminous, tapered racing line.
  function line(path: Path2D, width: number, color: CanvasGradient | string, dash: number[] = []) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke(path);
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
  }
  const trail = curve(d - 1500, d - 45);
  const tail = point(d - 1500),
    head = point(d),
    g = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
  g.addColorStop(0, "#ff100000");
  g.addColorStop(0.65, "#ff24008a");
  g.addColorStop(1, "#ff392d");
  ctx.globalAlpha = 0.16;
  line(trail, 17, g);
  ctx.globalAlpha = 0.32;
  line(trail, 8, g);
  ctx.globalAlpha = 1;
  line(trail, 2.2, g);
  if (scale < 3) {
    ctx.globalAlpha = smooth((3 - scale) / 1.15);
    line(curve(d + 80, d + 1450), 1.5, "#eee9e78a", [9, 9]);
    ctx.globalAlpha = 1;
  }
  if (studio > 0) {
    ctx.save();
    ctx.globalAlpha = studio;
    ctx.fillStyle = "#090c11";
    ctx.fillRect(-15000, -15000, 30000, 30000);
    const pos = point(d);
    ctx.translate(pos.x, pos.y);
    ctx.rotate(pos.angle);
    ctx.strokeStyle = "#38404c70";
    ctx.lineWidth = 0.28;
    ctx.beginPath();
    for (let j = -420; j <= 420; j += 10) {
      ctx.moveTo(j, -420);
      ctx.lineTo(j, 420);
      ctx.moveTo(-420, j);
      ctx.lineTo(420, j);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function light(scene: Scene, p: number, focus: { x: number; y: number; size: number }) {
  const { width: W, height: H, ctx, compact } = scene;
  const { x, y, size } = focus;
  // Pools of track light follow the car while the typography remains in shadow.
  const r = Math.max(size * 0.88, Math.min(W, H) * (0.55 + pulse(p, 3, 0.55) * 0.2));
  const vignette = ctx.createRadialGradient(x, y, r * 0.05, x, y, r);
  vignette.addColorStop(0, "#06070a00");
  vignette.addColorStop(0.44, "#06070a35");
  vignette.addColorStop(0.8, "#06070ace");
  vignette.addColorStop(1, "#06070afc");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);
  const wash = compact ? ctx.createLinearGradient(0, 0, 0, H) : ctx.createLinearGradient(0, 0, W, 0);
  const mask = (1 - pulse(p, 0, 0.49) - pulse(p, 5, 0.46)) * (1 - Math.sin(Math.PI * p) ** 4);
  if (compact) {
    wash.addColorStop(0, "#06070a");
    wash.addColorStop(0.4, "#06070aee");
    wash.addColorStop(0.65, "#06070a00");
  } else {
    const side = Math.round(p) % 2 === 1;
    wash.addColorStop(0, side ? "#06070a00" : "#06070a");
    wash.addColorStop(side ? 0.34 : 0.32, side ? "#06070a00" : "#06070af2");
    wash.addColorStop(side ? 0.66 : 0.64, side ? "#06070af2" : "#06070a00");
    wash.addColorStop(1, side ? "#06070a" : "#06070a00");
  }
  ctx.globalAlpha = mask;
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
}
function details(scene: Scene, d: number, studio: number) {
  const { ctx } = scene;
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 49);
  shadow.addColorStop(0, "#000");
  shadow.addColorStop(0.6, "#0009");
  shadow.addColorStop(1, "#0000");
  ctx.save();
  ctx.translate(2, 4);
  ctx.scale(1, 1.85);
  ctx.fillStyle = shadow;
  ctx.fillRect(-50, -50, 100, 100);
  ctx.restore();
  const glow = ctx.createRadialGradient(0, -69, 0, 0, -69, 29);
  glow.addColorStop(0, "#ff3624ea");
  glow.addColorStop(0.3, "#f9140150");
  glow.addColorStop(1, "#ff180000");
  ctx.fillStyle = glow;
  ctx.fillRect(-30, -100, 60, 60);
  if (studio > 0.001) {
    ctx.globalAlpha = studio;
    ctx.lineWidth = 0.22;
    ctx.strokeStyle = "#a0b2c575";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(35 * s, -75);
      ctx.lineTo(35 * s, 75);
      ctx.stroke();
      for (let i = -70; i <= 70; i += 2) {
        ctx.beginPath();
        ctx.moveTo(35 * s, i);
        ctx.lineTo((i % 10 ? 36 : 38) * s, i);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-38, 41 * s);
      ctx.lineTo(38, 41 * s);
      ctx.stroke();
    }
    ctx.strokeStyle = "#ff412eb5";
    ctx.lineWidth = 0.38;
    for (let j = 0; j < 6; j++)
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo((6 + j * 5) * s, 105);
        ctx.bezierCurveTo((7 + j * 5) * s, 56, (35 + j * 5) * s, 60, (29 + j * 5) * s, 4);
        ctx.bezierCurveTo((25 + j * 5) * s, -42, (40 + j * 5) * s, -49, (23 + j * 5) * s, -117);
        ctx.setLineDash([14 + j * 3, 5]);
        ctx.lineDashOffset = d * 0.14;
        ctx.globalAlpha = studio * (1 - j * 0.14);
        ctx.stroke();
      }
  }
}
export function draw(scene: Scene, p: number, intro: number) {
  const { ctx, road, ride, shade } = scene;
  const { width: W, height: H, compact } = scene;
  let [, d, cx, cy, length, angle] = camera(p);
  const tech = pulse(p, 2, 0.51),
    history = pulse(p, 4, 0.51),
    start = pulse(p, 0, 0.49),
    finish = pulse(p, 5, 0.46);
  const studio = clamp(tech * 0.94 + history);
  let size = length * Math.min(H, W * 0.64);
  if (compact) {
    cx = 0.5 + (cx - 0.5) * 0.32;
    cy = 0.74 - 0.19 * (start + finish) - 0.17 * Math.sin(Math.PI * p) ** 4;
    size = Math.min(0.92 * W, H * 0.46) * Math.min(1, length / 0.82);
    size *= 1 - 0.24 * (tech + history);
    const short = 1 - smooth((H - 550) / 230);
    size *= 1 - short * (0.31 * tech + 0.18 * history + 0.14 * pulse(p, 1, 0.47));
    cy += short * (0.037 * tech + 0.027 * pulse(p, 1, 0.47));
    angle = angle * (1 - 0.4 * (tech + history));
  }
  const q = point(d),
    z = size / 140;
  const x = W * cx - (1 - intro) * W * 0.92,
    y = H * cy;
  const rotation = angle * rad;
  // The circuit is a single pre-rendered surface. Move it without repainting it.
  const c = z * Math.cos(rotation - q.angle),
    s = z * Math.sin(rotation - q.angle);
  const dx = q.x + 480,
    dy = q.y - 3100;
  road.style.transform = `matrix(${c},${s},${-s},${c},${x - c * dx + s * dy},${y - s * dx - c * dy})`;
  ctx.setTransform(ctx.canvas.width / W, 0, 0, ctx.canvas.height / H, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation - q.angle);
  ctx.scale(z, z);
  ctx.translate(-q.x, -q.y);
  world(scene, d, z, studio);
  ctx.restore();

  light(scene, p, { x, y, size });
  shade.style.opacity = String(clamp(start + finish + 0.17));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(z, z);
  details(scene, d, studio);
  ctx.restore();
  ride.style.transform = `translate3d(${x - 263}px,${y - 500}px,0) rotate(${angle}deg) scale(${size / 1000})`;
}
