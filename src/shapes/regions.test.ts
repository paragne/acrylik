import { describe, expect, it } from 'vitest';
import { components, quantize } from './regions';

describe('quantize', () => {
  it('separates flat colors the same way every time', () => {
    const lab = new Float32Array(300 * 3);
    for (let i = 0; i < 300; i++) lab[i * 3] = [0.2, 0.5, 0.9][Math.floor(i / 100)]!;
    const labels = quantize(lab);
    expect(new Set(labels).size).toBe(3);
    expect(labels[0]).not.toBe(labels[150]);
    expect(quantize(lab)).toEqual(labels);
  });
});

describe('components', () => {
  it('does not connect diagonal pixels', () => {
    const { labels, count } = components(new Int32Array([1, 0, 0, 1]), 2, 2);
    expect(count).toBe(4);
    expect([...labels]).toEqual([0, 1, 2, 3]);
  });
  it('joins a bent region', () => {
    const { count } = components(new Int32Array([1, 1, 0, 1, 0, 1, 1, 1, 1]), 3, 3);
    expect(count).toBe(3);
  });
});
