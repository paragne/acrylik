import { describe, expect, it } from 'vitest';
import { bilateral } from './filter';

const gray = (width: number, height: number, value: (x: number, y: number) => number) => {
  const rgb = new Uint8ClampedArray(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) rgb.fill(value(x, y), (y * width + x) * 3, (y * width + x) * 3 + 3);
  return rgb;
};
const variance = (a: Uint8ClampedArray) => {
  const mean = a.reduce((s, v) => s + v, 0) / a.length;
  return a.reduce((s, v) => s + (v - mean) ** 2, 0) / a.length;
};

describe('bilateral', () => {
  it('keeps a hard edge', () => {
    const src = gray(20, 10, x => (x < 10 ? 20 : 220));
    const out = bilateral(src, 20, 10);
    expect(Math.abs(out[(5 * 20 + 9) * 3]! - 20)).toBeLessThanOrEqual(2);
    expect(Math.abs(out[(5 * 20 + 10) * 3]! - 220)).toBeLessThanOrEqual(2);
  });
  it('flattens noise', () => {
    const src = gray(40, 40, (x, y) => 128 + (((x * 7 + y * 13) % 17) - 8));
    expect(variance(bilateral(src, 40, 40))).toBeLessThan(variance(src) / 2);
  });
});
