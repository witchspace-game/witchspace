// A drawing into a hull (Mark, 18 November 2026: "What if the user could upload an image ... and then
// we build a NEO vector version"). Give it a top-down picture of a ship, nose up the page, and it
// finds her outline, makes it symmetrical, reduces it to a few points and raises a ridge along her
// back and a keel beneath. Every panel is a triangle, so every panel is flat and the hull is closed.
//
// Pure: no DOM, no Worker, so the site's ship editor and the AI connector can both run it.

import type { Vec3 } from './types';

/** A picture as RGBA bytes, row by row from the top. */
export interface Pixels {
  width: number;
  height: number;
  data: ArrayLike<number>;
}
/** A point in a drawing or a plan: x across, and either y down the page (pixels) or z towards the nose (a plan). */
export type P2 = [number, number];

/** How far a colour must be from the paper to count as ink (of 255, summed over red, green and blue). */
const INK = 90;

/**
 * Which pixels are the ship: 1 for her, 0 for the paper. The paper's colour is taken from the picture's
 * edge. Ink is anything far from it. Whatever the paper can't reach from the edge without crossing ink
 * is the ship, so a line drawing and a filled shape both work. Only the largest piece is kept.
 */
export function shipMask(img: Pixels): Uint8Array {
  const { width: w, height: h, data } = img;
  const edge: number[][] = [[], [], []];
  const sample = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    for (let k = 0; k < 3; k++) edge[k].push(data[i + k]);
  };
  for (let x = 0; x < w; x++) (sample(x, 0), sample(x, h - 1));
  for (let y = 0; y < h; y++) (sample(0, y), sample(w - 1, y));
  const paper = edge.map((c) => c.sort((a, b) => a - b)[c.length >> 1]);
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = data[i * 4 + 3] / 255;
    const d = Math.abs(data[i * 4] - paper[0]) + Math.abs(data[i * 4 + 1] - paper[1]) + Math.abs(data[i * 4 + 2] - paper[2]);
    ink[i] = d * a > INK ? 1 : 0;
  }
  // The paper outside her: everything reachable from the edge without crossing ink.
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  const reach = (i: number) => {
    if (!ink[i] && !outside[i]) (outside[i] = 1), stack.push(i);
  };
  for (let x = 0; x < w; x++) (reach(x), reach((h - 1) * w + x));
  for (let y = 0; y < h; y++) (reach(y * w), reach(y * w + w - 1));
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    if (x > 0) reach(i - 1);
    if (x < w - 1) reach(i + 1);
    if (i >= w) reach(i - w);
    if (i < w * (h - 1)) reach(i + w);
  }
  // Keep the largest piece.
  const piece = new Int32Array(w * h);
  let best = 0;
  let bestSize = 0;
  for (let s = 0, n = 0; s < w * h; s++) {
    if (outside[s] || piece[s]) continue;
    n++;
    let size = 0;
    stack.push(s);
    piece[s] = n;
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !outside[j] && !piece[j]) (piece[j] = n), stack.push(j);
    }
    if (size > bestSize) (bestSize = size), (best = n);
  }
  const mask = new Uint8Array(w * h);
  if (best) for (let i = 0; i < w * h; i++) mask[i] = piece[i] === best ? 1 : 0;
  return mask;
}

/** The line down her middle: the pixel column her weight balances on (it may be a half). */
export function axisOf(mask: Uint8Array, w: number): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i]) (sum += i % w), n++;
  return n ? Math.round((sum / n) * 2) / 2 : w / 2;
}

/** The same mask made symmetrical about the axis: a pixel is hers if it or its mirror image is. */
export function symmetrical(mask: Uint8Array, w: number, h: number, axis: number): Uint8Array {
  const out = new Uint8Array(mask);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const m = Math.round(2 * axis - x);
      if (mask[y * w + x] && m >= 0 && m < w) out[y * w + m] = 1;
    }
  return out;
}

/** Walk round the outside of the shape, clockwise on the page from its top-left pixel. Pixel coordinates. */
export function traceOutline(mask: Uint8Array, w: number, h: number): P2[] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  const start = mask.indexOf(1);
  if (start < 0) return [];
  const DIRS: P2[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const out: P2[] = [];
  let x = start % w;
  let y = Math.floor(start / w);
  const sx = x;
  const sy = y;
  let dir = 0;
  let first = -1;
  for (let guard = 0; guard < w * h * 4; guard++) {
    let moved = false;
    // Look for the next pixel of hers, turning clockwise from just behind the way we came.
    for (let k = 0; k < 8; k++) {
      const d = (dir + 6 + k) % 8;
      if (at(x + DIRS[d][0], y + DIRS[d][1])) {
        if (x === sx && y === sy) {
          if (first === d) return out; // back at the start, setting off the same way: all the way round
          if (first < 0) first = d;
        }
        out.push([x, y]);
        x += DIRS[d][0];
        y += DIRS[d][1];
        dir = d;
        moved = true;
        break;
      }
    }
    if (!moved) return [[x, y]]; // a single pixel
  }
  return out;
}

/** Fewer points along a run, keeping its shape: drop any point nearer than `tolerance` to the line through its neighbours' run. */
function thin(run: P2[], tolerance: number): P2[] {
  if (run.length < 3) return run;
  const [a, b] = [run[0], run[run.length - 1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
  let far = 0;
  let at = 0;
  for (let i = 1; i < run.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - run[i][1]) - (a[0] - run[i][0]) * (b[1] - a[1])) / len;
    if (d > far) (far = d), (at = i);
  }
  if (far <= tolerance) return [a, b];
  return [...thin(run.slice(0, at + 1), tolerance).slice(0, -1), ...thin(run.slice(at), tolerance)];
}

/**
 * Her starboard half as a plan: points from the nose to the tail, x out from the middle (never
 * negative), z towards the nose, both in pixels, reduced to `points` at most. The first and last
 * are on the middle line.
 */
export function halfPlan(outline: P2[], axis: number, points = 8): P2[] {
  if (outline.length < 3) return [];
  const plan: P2[] = outline.map(([x, y]) => [x - axis, -y]);
  // The longest run of the outline on her starboard side, in the order it was walked: nose to tail.
  const n = plan.length;
  let best: P2[] = [];
  for (let s = 0; s < n; s++) {
    if (plan[s][0] < 0 || plan[(s + n - 1) % n][0] >= 0) continue;
    const run: P2[] = [];
    for (let i = s; run.length < n && plan[i % n][0] >= 0; i++) run.push(plan[i % n]);
    if (run.length > best.length) best = run;
  }
  if (best.length < 2) return [];
  const run: P2[] = [[0, best[0][1]], ...best, [0, best[best.length - 1][1]]];
  // Loosen the tolerance until few enough points are left.
  const size = Math.max(...run.map((p) => Math.hypot(p[0], p[1] - run[0][1])));
  let out = run;
  for (let t = size * 0.006; t < size; t *= 1.25) {
    out = thin(run, t);
    if (out.length <= points) break;
  }
  // No two points on top of each other.
  return out.filter((p, i) => i === 0 || Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]) > 1e-6);
}

export interface HullOptions {
  /** Her length in metres, nose to tail (60 if not given). */
  length?: number;
  /** The widest she may be, in metres: she's scaled down to fit (88, just inside the docking slot). */
  maxWidth?: number;
  /** How high her back rises, as a share of her body's width (0.16). */
  rise?: number;
}

/**
 * A hull from her starboard half-plan (from `halfPlan`, or drawn by hand: nose first, tail last, both
 * on the middle line).
 *
 * - **Her body** is everything you can reach by going straight out from the middle line. It's cut
 *   into stations along her length, and her back rises (and her keel falls) in proportion to her
 *   width at each, like a roof of one pitch, which is what makes every panel between two stations
 *   flat. A blunt nose or a flat stern becomes a face.
 * - **A fin** is anything beyond that: a barb swept back, a wing swept forward. Each is its own
 *   thin closed piece with a small ridge, standing against her body.
 *
 * Returns the ship file's geometry: nose towards +z, up +y, metres.
 */
export function hullFromHalfPlan(half: P2[], opts: HullOptions = {}): { vertices: Vec3[]; faces: number[][] } {
  if (half.length < 3) return { vertices: [], faces: [] };
  const zs0 = half.map((p) => p[1]);
  const [zHi, zLo] = [Math.max(...zs0), Math.min(...zs0)];
  const wide = Math.max(...half.map((p) => p[0]));
  if (wide <= 0 || zHi <= zLo) return { vertices: [], faces: [] };
  let scale = (opts.length ?? 60) / (zHi - zLo);
  if (wide * 2 * scale > (opts.maxWidth ?? 88)) scale = (opts.maxWidth ?? 88) / (wide * 2);
  const mid = (zHi + zLo) / 2;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  let rim: P2[] = half.map(([x, z]) => [r1(Math.max(0, x) * scale), r1((z - mid) * scale)]);
  rim[0][0] = rim[rim.length - 1][0] = 0;
  rim = rim.filter((p, i) => i === 0 || p[0] !== rim[i - 1][0] || p[1] !== rim[i - 1][1]);
  const EPS = 0.02;
  const [top, bottom] = [Math.max(...rim.map((p) => p[1])), Math.min(...rim.map((p) => p[1]))];

  /** How far out her body goes at a height z: the nearest crossing of her rim, and the rim edge it is on. */
  const reach = (z: number): { x: number; edge: number } | null => {
    let best: { x: number; edge: number } | null = null;
    for (let i = 0; i < rim.length - 1; i++) {
      const [a, b] = [rim[i], rim[i + 1]];
      if (a[1] === b[1] || z > Math.max(a[1], b[1]) || z < Math.min(a[1], b[1])) continue;
      const x = a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]);
      if (!best || x < best.x) best = { x, edge: i };
    }
    return best;
  };
  /** The same, exactly at z, as seen from just above it or just below it. */
  const beside = (z: number, above: boolean): number | null => {
    const hit = reach(z + (above ? EPS : -EPS));
    if (!hit) return null;
    const [a, b] = [rim[hit.edge], rim[hit.edge + 1]];
    return r1(a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]));
  };

  // Her stations, nose to tail: at every height where her rim has a point. Where her width jumps
  // (the back of a barb), two stations at the same height make a step.
  let stations: P2[] = [];
  for (const z of [...new Set(rim.map((p) => p[1]))].sort((p, q) => q - p)) {
    const [above, below] = [z < top ? beside(z, true) : null, z > bottom ? beside(z, false) : null];
    if (above !== null) stations.push([above, z]);
    if (below !== null && below !== above) stations.push([below, z]);
  }
  // Drop a station that lies on the straight line between its neighbours.
  const straight = (a: P2, b: P2, c: P2) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 0.05 * Math.hypot(c[0] - a[0], c[1] - a[1]);
  for (let i = stations.length - 2; i > 0; i--) if (straight(stations[i - 1], stations[i], stations[i + 1])) stations.splice(i, 1);
  if (stations.length < 2) return { vertices: [], faces: [] };

  const bodyWide = Math.max(...stations.map((p) => p[0]));
  const pitch = Math.max(2, Math.min(12, bodyWide * 2 * (opts.rise ?? 0.16))) / (bodyWide || 1);
  const vertices: Vec3[] = [];
  const faces: number[][] = [];
  const add = (x: number, y: number, z: number) => vertices.push([x, r1(y), z]) - 1;
  /** A flat panel, turned to face the way `out` points. */
  const face = (ix: number[], out: Vec3) => {
    const ring = ix.filter((v, i) => v !== ix[(i + 1) % ix.length]);
    if (new Set(ring).size < 3) return;
    const [p, q, r] = [vertices[ring[0]], vertices[ring[1]], vertices[ring[2]]];
    const n: Vec3 = [(q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]), (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]), (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])];
    faces.push(n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0 ? ring : [...ring].reverse());
  };

  // Her body. At each station: the ridge of her back, her keel, and her rim to starboard and port.
  // Where she comes to a point on the middle line the four are one.
  const at = stations.map(([x, z]) => {
    if (x === 0) {
      const v = add(0, 0, z);
      return { back: v, keel: v, star: v, port: v };
    }
    return { back: add(0, x * pitch, z), keel: add(0, -x * pitch * 0.75, z), star: add(x, 0, z), port: add(-x, 0, z) };
  });
  for (let i = 0; i < at.length - 1; i++) {
    const [a, b] = [at[i], at[i + 1]];
    // A step in her width is a wall facing forward or aft; otherwise the panels face up and down.
    const step = stations[i][1] === stations[i + 1][1];
    const fore = stations[i][0] < stations[i + 1][0] ? 1 : -1;
    for (const side of ['star', 'port'] as const) {
      face([a.back, a[side], b[side], b.back], step ? [0, 0, fore] : [0, 1, 0]);
      face([a.keel, a[side], b[side], b.keel], step ? [0, 0, fore] : [0, -1, 0]);
    }
  }
  // A blunt nose and a flat stern.
  for (const [end, out] of [[at[0], [0, 0, 1]], [at[at.length - 1], [0, 0, -1]]] as [typeof at[0], Vec3][]) {
    if (end.back === end.keel) continue;
    face([end.back, end.star, end.keel], out);
    face([end.back, end.port, end.keel], out);
  }

  // Her fins: the runs of her rim that lie beyond her body.
  const onBody = (a: P2, b: P2) => {
    if (a[1] === b[1]) {
      // A level edge is part of her body if it lies along a step (or her blunt nose or flat stern).
      const xs = stations.filter((p) => p[1] === a[1]).map((p) => p[0]);
      const [lo, hi] = [Math.min(0, ...xs), Math.max(...xs, 0)];
      return xs.length > 0 && Math.min(a[0], b[0]) >= lo - 0.15 && Math.max(a[0], b[0]) <= hi + 0.15;
    }
    const hit = reach((a[1] + b[1]) / 2);
    return hit !== null && Math.abs(hit.x - (a[0] + b[0]) / 2) < 0.15;
  };
  // Split each rim edge where her body's outline leaves it or joins it, so a fin starts exactly there.
  const cuts: P2[] = [];
  for (let i = 0; i < rim.length - 1; i++) {
    const [a, b] = [rim[i], rim[i + 1]];
    cuts.push(a);
    const on = stations.filter(([x, z]) => a[1] !== b[1] && z < Math.max(a[1], b[1]) - EPS && z > Math.min(a[1], b[1]) + EPS && Math.abs(a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) - x) < 0.15);
    on.sort((p, q) => (a[1] > b[1] ? q[1] - p[1] : p[1] - q[1]));
    cuts.push(...on);
  }
  cuts.push(rim[rim.length - 1]);
  const area = (poly: P2[]) => poly.reduce((s, p, i) => s + p[0] * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * p[1], 0) / 2;
  const whole = Math.abs(area(rim));
  for (let i = 0; i < cuts.length - 1; ) {
    if (onBody(cuts[i], cuts[i + 1])) {
      i++;
      continue;
    }
    const fin: P2[] = [cuts[i]];
    while (i < cuts.length - 1 && !onBody(cuts[i], cuts[i + 1])) fin.push(cuts[++i]);
    // Too small to matter (a wobble of the pencil), or not a shape at all.
    if (fin.length < 3 || Math.abs(area(fin)) < whole * 0.01) continue;
    const cx = fin.reduce((s, p) => s + p[0], 0) / fin.length;
    const cz = fin.reduce((s, p) => s + p[1], 0) / fin.length;
    const h = Math.max(0.6, Math.min(bodyWide * pitch * 0.4, Math.sqrt(Math.abs(area(fin))) * 0.12));
    for (const k of [1, -1]) {
      const ring = fin.map(([x, z]) => add(k * x, 0, z));
      const [up, down] = [add(k * r1(cx), h, r1(cz)), add(k * r1(cx), -h * 0.75, r1(cz))];
      ring.forEach((v, j) => {
        const w = ring[(j + 1) % ring.length];
        face([v, w, up], [0, 1, 0]);
        face([v, w, down], [0, -1, 0]);
      });
    }
  }
  return { vertices, faces };
}

/** The whole way: a top-down picture of a ship, nose up the page, into a hull. `points` is how many her half-outline keeps (8). */
export function hullFromPicture(img: Pixels, opts: HullOptions & { points?: number } = {}): { vertices: Vec3[]; faces: number[][]; half: P2[] } {
  const raw = shipMask(img);
  const axis = axisOf(raw, img.width);
  const mask = symmetrical(raw, img.width, img.height, axis);
  const half = halfPlan(traceOutline(mask, img.width, img.height), axis, opts.points ?? 8);
  return { ...hullFromHalfPlan(half, opts), half };
}
