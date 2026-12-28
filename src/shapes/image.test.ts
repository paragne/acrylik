import { describe, expect, it } from 'vitest';
import { fillCrop, prepare } from './image';
import { DEFAULT_CANVAS, type Pixels } from './types';

const none = { brightness: 0, contrast: 0, saturation: 0 };
function pixels(width: number, height: number, rgba: number[]): Pixels {
  return { width, height, data: new Uint8ClampedArray(rgba) };
}
const solid = (w: number, h: number, c: number[]) => pixels(w, h, Array.from({ length: w * h }, () => c).flat());

describe('fillCrop', () => {
  it('fills the canvas without stretching', () => {
    const [x, y, w, h] = fillCrop(400, 200, 0, DEFAULT_CANVAS, [0.5, 0.5]);
    expect(h).toBe(1);
    expect(w).toBeCloseTo((200 * 279.4) / 355.6 / 400);
    expect(x).toBeCloseTo((1 - w) / 2);
    expect(y).toBe(0);
  });
  it('swaps the source axes when rotated a quarter turn', () => {
    const [, , w, h] = fillCrop(400, 200, 90, { widthMm: 100, heightMm: 200 }, [0, 0]);
    expect([w, h]).toEqual([1, 1]);
  });
});

describe('prepare', () => {
  it('rotates clockwise', () => {
    const src = pixels(2, 1, [255, 0, 0, 255, 0, 0, 255, 255]);
    const out = prepare(src, [0, 0, 1, 1], 90, 2, none);
    expect([out.width, out.height]).toEqual([1, 2]);
    expect([...out.rgb]).toEqual([255, 0, 0, 0, 0, 255]);
  });
  it('puts transparent pixels on white', () => {
    const out = prepare(pixels(1, 1, [0, 0, 0, 0]), [0, 0, 1, 1], 0, 1, none);
    expect([...out.rgb]).toEqual([255, 255, 255]);
  });
  it('averages when shrinking', () => {
    const src = pixels(2, 1, [0, 0, 0, 255, 200, 200, 200, 255]);
    const out = prepare(src, [0, 0, 1, 1], 0, 1, none);
    expect([...out.rgb]).toEqual([100, 100, 100]);
  });
  it('gives the requested long edge for tiny photos', () => {
    const out = prepare(solid(8, 8, [10, 20, 30, 255]), [0, 0, 1, 1], 0, 350, none);
    expect([out.width, out.height]).toEqual([350, 350]);
  });
  it('gives at least one pixel across an extreme photo', () => {
    const out = prepare(solid(4000, 2, [0, 0, 0, 255]), [0, 0, 1, 1], 0, 350, none);
    expect([out.width, out.height]).toEqual([350, 1]);
  });
  it('applies brightness, contrast and saturation', () => {
    const src = solid(1, 1, [200, 100, 100, 255]);
    const run = (a: Partial<typeof none>) => [...prepare(src, [0, 0, 1, 1], 0, 1, { ...none, ...a }).rgb];
    expect(run({ brightness: 100 })).toEqual([255, 228, 228]);
    expect(run({ contrast: -100 })).toEqual([128, 128, 128]);
    const [r, g, b] = run({ saturation: -100 });
    expect(r).toBe(g);
    expect(g).toBe(b);
  });
});
