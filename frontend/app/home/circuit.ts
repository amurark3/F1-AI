export const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(max, n));
export const rad = Math.PI / 180;
export const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const blend = (a: number, b: number, t: number) => a + (b - a) * t;
export const pulse = (x: number, k: number, w: number) => 1 - smooth(Math.abs(x - k) / w);
export function weightedPosition(raw: number) {
  const distance = raw - Math.round(raw);
  return raw - (0.77 * Math.sin(distance * 2 * Math.PI)) / (2 * Math.PI);
}
// Integrate the direction of travel in equal distances along the circuit.
// Camera position, heading, colour and scale are sampled from that same path.
const turns = [
  [-3500, 0],
  [330, 0],
  [990, -65],
  [1810, 58],
  [2610, -48],
  [3290, 0],
  [3650, 0],
  [4460, 74],
  [5480, -72],
  [6520, 57],
  [6970, 0],
  [7410, 0],
  [8100, -46],
  [8660, 0],
  [12400, 0],
];
function easeKeys(arr: number[][], x: number) {
  let j = 0;
  while (j < arr.length - 2 && arr[j + 1][0] < x) j++;
  const a = arr[j],
    b = arr[j + 1];
  return blend(a[1], b[1], smooth((x - a[0]) / (b[0] - a[0])));
}
const route: Array<{ x: number; y: number; angle: number }> = [],
  step = 5,
  origin = 3500;
let X = 0,
  Y = 0;
for (let d = -origin; d <= 12400; d += step) {
  const angle = rad * easeKeys(turns, d),
    nx = Math.cos(angle),
    ny = Math.sin(angle);
  route.push({ x: X, y: Y, angle });
  X -= step * ny;
  Y += step * nx;
}
export function point(d: number) {
  const f = clamp((d + origin) / step, 0, route.length - 1.01),
    i = Math.floor(f),
    a = route[i],
    b = route[i + 1],
    k = f - i;
  return { x: blend(a.x, b.x, k), y: blend(a.y, b.y, k), angle: blend(a.angle, b.angle, k) };
}
export function curve(d0: number, d1: number) {
  const path = new Path2D();
  for (let d = d0; d <= d1; d += step) {
    const { x, y } = point(d);
    path.lineTo(x, y);
  }
  return path;
}
const frames = [
  // Scroll, distance, horizontal and vertical focus, car length, screen heading.
  [0, 0, 0.5, 0.535, 0.85, -90],
  [0.24, 240, 0.56, 0.535, 0.68, -76],
  [0.55, 850, 0.52, 0.49, 0.24, -28],
  [1, 1590, 0.265, 0.5, 0.49, 26],
  [1.36, 2100, 0.335, 0.495, 0.28, 5],
  [1.62, 2650, 0.58, 0.49, 0.47, -43],
  [2, 3430, 0.745, 0.515, 0.825, -13],
  [2.23, 3600, 0.75, 0.55, 0.95, 4],
  [2.56, 4300, 0.54, 0.49, 0.32, 60],
  [3, 5210, 0.27, 0.51, 0.205, 6],
  [3.37, 5660, 0.36, 0.54, 0.15, -52],
  [3.67, 6400, 0.625, 0.5, 0.56, -14],
  [4, 7100, 0.765, 0.53, 1.27, 26],
  [4.25, 7380, 0.725, 0.495, 1.03, 42],
  [4.62, 8110, 0.51, 0.52, 0.31, 84],
  [5, 8930, 0.5, 0.535, 0.82, 90],
];
export function camera(p: number) {
  let i = 0;
  while (i < frames.length - 2 && frames[i + 1][0] < p) i++;
  const a = frames[i],
    b = frames[i + 1],
    before = frames[Math.max(0, i - 1)],
    after = frames[Math.min(frames.length - 1, i + 2)];
  const u = clamp((p - a[0]) / (b[0] - a[0])),
    k = u * u * (3 - 2 * u),
    dt = b[0] - a[0];
  return a.map((v, j) => {
    const m0 = (b[j] - before[j]) / (b[0] - before[0]),
      m1 = (after[j] - v) / (after[0] - a[0]);
    return blend(v, b[j], k) + dt * u * (1 - u) * (m0 * (1 - u) - m1 * u);
  });
}
