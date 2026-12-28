import { describe, expect, it } from 'vitest';
import { bleed, contains, labelPoint, pathArea } from './geometry';
import type { Path } from './types';

const canvas = { widthMm: 100, heightMm: 100 };
const square = (x: number, y: number, side: number) =>
  Float32Array.from([x, y, x + side, y, x + side, y + side, x, y + side]);
const hole = (x: number, y: number, side: number) =>
  Float32Array.from([x, y, x, y + side, x + side, y + side, x + side, y]);
const path = (...rings: Float32Array[]): Path => ({ rings });

describe('areas and hit testing', () => {
  const ring = path(square(10, 10, 20), hole(15, 15, 10));
  it('subtracts holes', () => expect(pathArea(ring)).toBeCloseTo(300));
  it('knows inside from hole', () => {
    expect(contains(ring, 12, 12)).toBe(true);
    expect(contains(ring, 20, 20)).toBe(false);
    expect(contains(ring, 50, 50)).toBe(false);
  });
});

describe('bleed', () => {
  it('extends only under later objects', () => {
    const painted = bleed(path(square(10, 10, 20)), [path(square(30, 10, 20))], 3, canvas);
    expect(pathArea(painted)).toBeCloseTo(400 + 60, 0);
    expect(contains(painted, 32, 20)).toBe(true);
    expect(contains(painted, 8, 20)).toBe(false);
  });
  it('changes nothing without later objects', () => {
    expect(pathArea(bleed(path(square(10, 10, 20)), [], 3, canvas))).toBeCloseTo(400, 1);
  });
  it('stays on the canvas and drops pieces that do not touch the shape', () => {
    const painted = bleed(path(square(0, 0, 20)), [path(square(22, 0, 10))], 3, canvas);
    expect(pathArea(painted)).toBeCloseTo(400, 1);
    for (const ring of painted.rings) for (const v of ring) expect(v).toBeGreaterThanOrEqual(0);
  });
});

describe('labelPoint', () => {
  it('lies inside a C shape', () => {
    const c = path(Float32Array.from([10, 10, 60, 10, 60, 20, 20, 20, 20, 50, 60, 50, 60, 60, 10, 60]));
    const label = labelPoint(c, canvas);
    expect(label.leader).toBeUndefined();
    expect(contains(c, label.x, label.y)).toBe(true);
  });
  it('uses a leader when the number does not fit', () => {
    const strip = path(Float32Array.from([10, 10, 60, 10, 60, 11, 10, 11]));
    const label = labelPoint(strip, canvas);
    expect(contains(strip, label.x, label.y)).toBe(false);
    expect(contains(strip, ...label.leader!)).toBe(true);
  });
});
