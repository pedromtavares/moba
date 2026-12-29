import {random} from './ink.js';

const {cos, sin, PI, hypot, max, min} = Math;
export const carbon = '#120b1b', paper = '#fff6d9';

// Lay a tapered stroke along a centre line. The dark cut is deliberately
// off-register. Pigment, dry bristles and the paper streak all follow the
// same pressure profile, even when a replay jumps straight to this frame.
export function stroke(ink, path, width, color, seed = 0, light = paper) {
  const n = path.length - 1;
  if (n < 1 || width <= .001) return;
  const edge = [];
  for (let i = 0; i <= n; i++) {
    const [x, y] = path[i];
    const a = path[max(i - 1, 0)], b = path[min(i + 1, n)];
    const dx = b[0] - a[0], dy = b[1] - a[1], t = i / n;
    const pressure = sin(PI * t) ** .73 * (1.28 - .62 * t);
    const w = width * pressure * (.88 + random(i + seed) * .2) / (hypot(dx, dy) || 1);
    edge.push([x, y, -dy * w, dx * w]);
  }
  function band(lo, hi, pigment, start = 0, end = n) {
    const outline = [];
    for (let i = start; i <= end; i++) {
      const [x, y, dx, dy] = edge[i];
      const j = (i - start) * 2, k = (2 * end - start - i + 1) * 2;
      outline[j] = x + dx * lo;
      outline[j + 1] = y + dy * lo;
      outline[k] = x + dx * hi;
      outline[k + 1] = y + dy * hi;
    }
    ink.poly(outline, pigment);
    if (width > 7 && pigment === color) ink.halftone(outline, .38);
  }
  band(-1.21, 1.47, carbon);
  band(-1, .88, color);
  if (light) band(-.52, .16, light);
  if (width < 3 || n < 6) return;
  band(-1.69, -1.52, color, 0, Math.ceil(n * .7));
  band(.51, .64, carbon, Math.floor(n * .29), n);
  band(1.72, 1.86, light || color, Math.floor(n * .36), n);
}

// Broken arcs open at the trailing edge of the brush.
export function arc(ink, r, start, sweep, width, color, seed = 0) {
  const count = max(8, Math.ceil(Math.abs(sweep) * 8));
  const path = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count, theta = start + t * sweep;
    const d = r * (.975 + t * .051 + .009 * sin(t * 8 + seed));
    path.push([d * cos(theta), d * sin(theta)]);
  }
  stroke(ink, path, min(width, r * .28), color, seed);
}

// A three-ink contact print. Leave gaps in the long side rays so the
// illustration remains visible through the edges of the impact.
export function burst(ink, extent, color) {
  const {poly, halftone} = ink;
  const silhouette = [];
  for (let i = 0; i < 17; i++) {
    const a = (i + .36 * random(i)) * PI * 2 / 17;
    const d = extent * (i % 4 ? .26 + .42 * random(i + .68) : .92);
    const knee = extent * (.12 + random(i + .11) * .1);
    silhouette.push(d * cos(a), d * sin(a), knee * cos(a + .12), knee * sin(a + .12));
  }
  poly(silhouette, carbon);
  const wash = silhouette.map(v => v * .83);
  poly(wash, color);
  halftone(wash, .7);
  poly(silhouette.map((v, i) => v * (i % 2 ? .47 : .61)), paper);
  for (let i = 0; i < 8; i++) {
    const a = i * .785 + .22;
    const x = cos(a) * extent, y = sin(a) * extent;
    const tip = .81 + .8 * random(i + 1.2);
    poly([x * .16, y * .16, x * tip, y * tip, x * .4 - y * .018, y * .4 + x * .018], i % 3 ? paper : carbon);
  }
}
