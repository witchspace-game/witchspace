import { describe, expect, it } from 'vitest';
import { STARS, starSize } from './look';

describe('the stars', () => {
  it("stay one pixel on a dense screen, so they don't set off the glow and wear a halo", () => {
    // What reaches the screen is the size times the pixel ratio.
    for (const ratio of [1.5, 2, 3]) expect(starSize(ratio) * ratio).toBeCloseTo(STARS.maxPixels);
  });

  it("are as they were on a computer's 1× screen", () => {
    expect(starSize(1)).toBe(STARS.size);
    expect(starSize(0.9)).toBe(STARS.size);
  });
});
