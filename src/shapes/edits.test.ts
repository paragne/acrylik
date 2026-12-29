import { describe, expect, it } from 'vitest';
import { applyEdit } from './edits';
import type { Model } from './model';
import { paintModel } from './test-scene';
import { DEFAULT_SETTINGS, type Edit } from './types';

// 100 x 100 mm: a left, middle and right column; the left one has a shadow.
const base = () => {
  const model = paintModel(200, 200, (x, y) => [x < 60 ? 1 : x < 140 ? 2 : 3, x < 60 && y > 120 ? 9 : 0]);
  // A dark square inside the middle column that only the fine regions know about.
  for (let y = 60; y < 100; y++)
    for (let x = 80; x < 120; x++) {
      model.fine[y * 200 + x] = 50;
      model.lab.set([0.2, 0, 0], (y * 200 + x) * 3);
    }
  return model;
};
const at = (m: Model, x: number, y: number) => m.object[y * 2 * m.width + x * 2]!;
const toneAt = (m: Model, x: number, y: number) => m.tone[y * 2 * m.width + x * 2]!;
function changed(edit: Edit, model = base()): Model {
  const result = applyEdit(model, edit, DEFAULT_SETTINGS);
  if ('skipped' in result) throw new Error(result.skipped);
  return result.model;
}
const skipped = (edit: Edit) => {
  const result = applyEdit(base(), edit, DEFAULT_SETTINGS);
  return 'skipped' in result ? result.skipped : undefined;
};

describe('applyEdit', () => {
  it('moves an object to another depth, in front of those already there', () => {
    const m = changed({ op: 'setDepth', at: [10, 10], depth: 'foreground' });
    expect(m.objects.get(1)!.depth).toBe('foreground');
  });
  it('merges two touching objects and keeps their colors as tones', () => {
    const m = changed({ op: 'mergeObjects', a: [10, 10], b: [50, 10] });
    expect(at(m, 10, 10)).toBe(at(m, 50, 10));
    expect(m.objects.size).toBe(2);
    expect(toneAt(m, 50, 10)).not.toBe(0);
  });
  it('splits an object along a line', () => {
    const m = changed({ op: 'splitObject', line: [[20, 25], [80, 25]] });
    expect(m.objects.size).toBe(4);
    expect(at(m, 50, 10)).not.toBe(at(m, 50, 80));
    expect(m.objects.get(at(m, 50, 10))!.depth).toBe(m.objects.get(at(m, 50, 80))!.depth);
  });
  it('adds detail where finer regions differ', () => {
    const m = changed({ op: 'detail', path: [[50, 40]], radiusMm: 15, amount: 1 });
    const id = toneAt(m, 50, 40);
    expect(id).not.toBe(0);
    expect(m.kinds.get(id)).toBe('detail');
    expect(toneAt(m, 50, 70)).toBe(0);
  });
  it('removes tones under the brush', () => {
    const m = changed({ op: 'detail', path: [[0, 80], [30, 80]], radiusMm: 25, amount: -1 });
    expect(toneAt(m, 10, 80)).toBe(0);
  });
  it('leaves the input model alone', () => {
    const model = base();
    changed({ op: 'mergeObjects', a: [10, 10], b: [50, 10] }, model);
    changed({ op: 'detail', path: [[50, 40]], radiusMm: 15, amount: 1 }, model);
    expect(model).toEqual(base());
  });
  it('explains what it cannot do', () => {
    expect(skipped({ op: 'setDepth', at: [500, 10], depth: 'middle' })).toBe('Tap a shape on the canvas.');
    expect(skipped({ op: 'setDepth', at: [10, 10], depth: 'middle' })).toBe('Nothing to change here.');
    expect(skipped({ op: 'mergeObjects', a: [10, 10], b: [20, 20] })).toBe('Pick two different objects that touch.');
    expect(skipped({ op: 'mergeObjects', a: [10, 10], b: [90, 10] })).toBe('Pick two different objects that touch.');
    expect(skipped({ op: 'splitObject', line: [[40, 25], [50, 25]] })).toBe('Draw the line all the way across the object.');
    expect(skipped({ op: 'detail', path: [[85, 20]], radiusMm: 5, amount: 1 })).toBe('Nothing to change here.');
    expect(skipped({ op: 'detail', path: [[85, 20]], radiusMm: 5, amount: -1 })).toBe('Nothing to change here.');
  });
});
