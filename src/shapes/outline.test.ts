import { describe, expect, it } from 'vitest';
import { trace } from './outline';
import { paintModel } from './test-scene';

const points = (ring: Float32Array) =>
  Array.from({ length: ring.length / 2 }, (_, i): [number, number] => [ring[2 * i]!, ring[2 * i + 1]!]);
const area = (ring: Float32Array) =>
  points(ring).reduce((s, [x, y], i, all) => {
    const [u, v] = all[(i + 1) % all.length]!;
    return s + (x * v - u * y) / 2;
  }, 0);

describe('trace', () => {
  it('turns a rasterized disc into a smooth circle', () => {
    const out = trace(paintModel(100, 100, (x, y) => [Math.hypot(x + 0.5 - 50, y + 0.5 - 50) < 20 ? 2 : 1]));
    const [ring] = out.objects.get(2)!;
    expect(out.quality.allTurn).toBeLessThan(8);
    // A tight string may move in by the 0.9 mm tolerance of a strong edge, never further.
    for (const [x, y] of points(ring!)) expect(Math.abs(Math.hypot(x - 25, y - 25) - 10)).toBeLessThan(1.1);
  });
  it('straightens a staircase', () => {
    const out = trace(paintModel(120, 120, (x, y) => [y > x * 0.6 + 20 + ((x >> 1) % 2) ? 2 : 1]));
    expect(out.quality.allTurn).toBeLessThanOrEqual(4);
    expect(out.quality.objectTurn).toBeLessThanOrEqual(3);
  });
  it('gives neighbors the same points along their common edge', () => {
    const out = trace(paintModel(80, 80, (x, y) => [x + 5 * Math.sin(y / 9) < 40 ? 1 : 2]));
    const inner = (id: number) =>
      points(out.objects.get(id)![0]!).filter(([x, y]) => x > 0 && x < 40 && y > 0 && y < 40).map(String).sort();
    expect(inner(1).length).toBeGreaterThan(20);
    expect(inner(1)).toEqual(inner(2));
  });
  it('keeps the frame exact', () => {
    const out = trace(paintModel(80, 60, x => [x < 40 ? 1 : 2]));
    const all = points(out.objects.get(1)![0]!);
    expect(Math.min(...all.map(p => p[0]))).toBe(0);
    expect(Math.min(...all.map(p => p[1]))).toBe(0);
    expect(Math.max(...all.map(p => p[1]))).toBe(30);
    expect(all).toContainEqual([0, 0]);
  });
  it('returns an outer ring and a hole', () => {
    const out = trace(paintModel(100, 100, (x, y) => {
      const r = Math.hypot(x - 50, y - 50);
      return [r < 35 && r > 15 ? 2 : 1];
    }));
    const rings = out.objects.get(2)!;
    expect(rings).toHaveLength(2);
    expect(area(rings[0]!)).toBeGreaterThan(0);
    expect(area(rings[1]!)).toBeLessThan(0);
  });
  it('runs an object edge straight through where a tone line meets it', () => {
    const out = trace(paintModel(100, 100, (x, y) => (y < 50 ? [1, x < 50 ? 0 : 7] : [2])));
    const near = points(out.objects.get(2)![0]!).filter(([x, y]) => x > 20 && x < 30 && y < 40);
    expect(near.length).toBeGreaterThan(5);
    for (const [, y] of near) expect(Math.abs(y - 25)).toBeLessThan(0.4);
    expect(out.tones.get(7)).toHaveLength(1);
  });
  it('never crosses itself on a fine checkerboard', () => {
    const out = trace(paintModel(64, 64, (x, y) => [1 + (((x >> 2) + (y >> 2)) % 2) + 2 * ((x >> 2) + 16 * (y >> 2))]));
    expect(out.quality.crossings).toBe(0);
  });
});
