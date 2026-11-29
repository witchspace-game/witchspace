import { describe, expect, it } from 'vitest';
import { frameSize } from './recorder';

const area = ({ width, height }: { width: number; height: number }) => Math.ceil(width / 16) * 16 * (Math.ceil(height / 16) * 16);

describe("the flight recorder's picture size", () => {
  it('is what it was for an ordinary screen and a phone', () => {
    expect(frameSize(1920, 1080, 1080)).toEqual({ width: 1920, height: 1080 });
    expect(frameSize(2560, 1440, 1080)).toEqual({ width: 1920, height: 1080 });
    expect(frameSize(1688, 780, 720)).toEqual({ width: 1558, height: 720 });
  });

  it('shrinks a very wide window to what the encoder will take, keeping its shape', () => {
    // Mark's Chrome window, 29 November 2026: 2500×930 stopped the encoder.
    const s = frameSize(2500, 930, 1080);
    expect(area(s)).toBeLessThanOrEqual(2_097_152);
    expect(s.width % 2).toBe(0);
    expect(s.height % 2).toBe(0);
    expect(s.width / s.height).toBeCloseTo(2500 / 930, 1);
    expect(s.height).toBeGreaterThan(800);
    for (const [w, h] of [[3440, 1440], [5120, 1440], [3840, 1080], [2880, 900]]) expect(area(frameSize(w, h, 1080))).toBeLessThanOrEqual(2_097_152);
  });
});
