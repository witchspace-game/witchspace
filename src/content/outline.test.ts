import { describe, expect, it } from 'vitest';
import { checkGeometry } from './geometry';
import { halfPlan, hullFromHalfPlan, hullFromPicture, shipMask, traceOutline, type P2, type Pixels } from './outline';
import { slotProblem } from './slot';

/** A white page with a shape drawn on it in black: `inked(x, y)` says where. */
function page(w: number, h: number, inked: (x: number, y: number) => boolean): Pixels {
  const data = new Uint8Array(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inked(x, y)) data.set([0, 0, 0, 255], (y * w + x) * 4);
  return { width: w, height: h, data };
}
/** Inside a polygon? */
const within = (poly: P2[]) => (x: number, y: number) => {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = [poly[i], poly[j]];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
};
// An arrowhead with barbs swept back and a notch behind each, nose up the page.
const ARROW: P2[] = [[60, 10], [100, 95], [78, 75], [84, 120], [36, 120], [42, 75], [20, 95]];

describe('a drawing into a hull', () => {
  it('finds the ship in a filled drawing, and in a line drawing of the same shape', () => {
    const filled = shipMask(page(120, 130, within(ARROW)));
    // The same shape as a pen line: only the pixels of hers that touch the paper.
    const inShape = within(ARROW);
    const edge = (x: number, y: number) => inShape(x, y) && [-2, -1, 0, 1, 2].some((dx) => [-2, -1, 0, 1, 2].some((dy) => !inShape(x + dx, y + dy)));
    const drawn = shipMask(page(120, 130, edge));
    const count = (m: Uint8Array) => m.reduce((s, v) => s + v, 0);
    expect(count(filled)).toBeGreaterThan(2000);
    // The line drawing's inside counts as ship too.
    expect(count(drawn)).toBe(count(filled));
  });

  it('keeps only the largest piece, so a stray mark is not the ship', () => {
    const img = page(120, 130, (x, y) => within(ARROW)(x, y) || (x < 4 && y > 100 && y < 104));
    const mask = shipMask(img);
    expect(mask[102 * 120 + 2]).toBe(0);
  });

  it('reduces her outline to a few points, nose first and tail last, on the middle line', () => {
    const img = page(120, 130, within(ARROW));
    const mask = shipMask(img);
    const half = halfPlan(traceOutline(mask, 120, 130), 60, 8);
    expect(half.length).toBeGreaterThanOrEqual(4);
    expect(half.length).toBeLessThanOrEqual(8);
    expect(half[0][0]).toBe(0);
    expect(half[half.length - 1][0]).toBe(0);
    expect(half[0][1]).toBeGreaterThan(half[half.length - 1][1]);
    expect(half.every((p) => p[0] >= 0)).toBe(true);
  });

  it('makes a closed hull of flat panels that passes the ship checks and fits the docking slot', () => {
    const { vertices, faces, half } = hullFromPicture(page(120, 130, within(ARROW)), { length: 80 });
    expect(half.length).toBeGreaterThan(3);
    const report = checkGeometry(vertices, faces);
    expect(report.errors).toEqual([]);
    expect(faces.length).toBeLessThanOrEqual(60);
    expect(slotProblem({ role: 'trader', geometry: { vertices, faces } })).toBeNull();
    // Symmetrical: every point has its mirror image.
    for (const [x, y, z] of vertices) expect(vertices.some((v) => v[0] === -x && v[1] === y && v[2] === z)).toBe(true);
    // Her length is what was asked for.
    const zs = vertices.map((v) => v[2]);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(80, 0);
  });

  it('scales her down when she would be too wide for the slot', () => {
    // A plan far wider than she is long.
    const { vertices } = hullFromHalfPlan([[0, 10], [100, 0], [0, -10]], { length: 60 });
    expect(Math.max(...vertices.map((v) => Math.abs(v[0]))) * 2).toBeLessThanOrEqual(88);
  });

  it('makes nothing from an empty page', () => {
    expect(hullFromPicture(page(40, 40, () => false)).faces).toEqual([]);
  });
});
