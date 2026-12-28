import { describe, expect, it } from 'vitest';
import { MinHeap } from './heap';
import { mergeRegions } from './merge';

const gray = (values: number[]) => Float32Array.from(values.flatMap(v => [v, 0, 0]));

describe('MinHeap', () => {
  it('pops in key order', () => {
    const heap = new MinHeap<string>();
    for (const [k, v] of [[3, 'c'], [1, 'a'], [2, 'b']] as const) heap.push(k, v);
    expect([heap.pop()?.value, heap.pop()?.value, heap.pop()?.value, heap.pop()]).toEqual(['a', 'b', 'c', undefined]);
  });
});

describe('mergeRegions', () => {
  it('gives a speck to the most similar neighbor, not the longest border', () => {
    // The speck (2) borders region 0 on three sides and region 1 on one.
    const labels = Int32Array.from([0, 0, 0, 0, 2, 1, 0, 0, 0]);
    const lab = gray([0.2, 0.2, 0.2, 0.2, 0.8, 0.9, 0.2, 0.2, 0.2]);
    const out = mergeRegions(labels, lab, 3, 3, { lightnessWeight: 1, minPixels: 2 });
    expect(out[4]).toBe(out[5]);
    expect(out[4]).not.toBe(out[0]);
  });
  it('joins the most similar neighbors down to the target', () => {
    const labels = Int32Array.from([0, 1, 2, 3]);
    const out = mergeRegions(labels, gray([0.1, 0.15, 0.8, 0.82]), 4, 1, { lightnessWeight: 1, minPixels: 1, target: 2 });
    expect([...out]).toEqual([0, 0, 1, 1]);
  });
  it('never joins across groups', () => {
    const labels = Int32Array.from([0, 1]);
    const out = mergeRegions(labels, gray([0.5, 0.5]), 2, 1, {
      lightnessWeight: 1, minPixels: 5, target: 1, group: Int32Array.from([0, 1]),
    });
    expect([...out]).toEqual([0, 1]);
  });
  it('joins neighbors of the same color even below the target', () => {
    const labels = Int32Array.from([0, 1, 2]);
    const out = mergeRegions(labels, gray([0.5, 0.501, 0.8]), 3, 1, { lightnessWeight: 1, minPixels: 1, sameWithin: 0.005 });
    expect([...out]).toEqual([0, 0, 1]);
  });
  it('handles many regions quickly', () => {
    const side = 200;
    const labels = Int32Array.from({ length: side * side }, (_, i) => i);
    const lab = gray(Array.from({ length: side * side }, (_, i) => ((i % side) + Math.floor(i / side)) % 2 ? 0.8 : 0.2));
    const start = performance.now();
    const out = mergeRegions(labels, lab, side, side, { lightnessWeight: 1, minPixels: 40, target: 14 });
    expect(performance.now() - start).toBeLessThan(2000);
    expect(new Set(out).size).toBeLessThanOrEqual(14);
  });
});
