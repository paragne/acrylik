import { describe, expect, it } from 'vitest';
import { oklabImage, toPaintRange } from './color';

describe('color', () => {
  it('converts white to OKLab', () => {
    const [l, a, b] = oklabImage(new Uint8ClampedArray([255, 255, 255]), 1, 1);
    expect(l).toBeCloseTo(1, 3);
    expect(a).toBeCloseTo(0, 3);
    expect(b).toBeCloseTo(0, 3);
  });
  it('compresses only the darks and caps white', () => {
    const out = toPaintRange(new Float32Array([0, 0.1, -0.1, 0.55, 0, 0, 1, 0, 0]));
    expect(out[0]).toBeCloseTo(0.355);
    expect(out[1]).toBeCloseTo(0.1);
    expect(out[2]).toBeCloseTo(-0.1);
    expect(out[3]).toBeCloseTo(0.55);
    expect(out[6]).toBeCloseTo(0.985);
  });
});
