import { describe, expect, it } from 'vitest';
import { buildTable, toLab } from '../mixing/mixer';
import { build } from './build';
import { fillCrop, prepare } from './image';
import { checkInvariants } from './invariants';
import { assignMixes } from './recipes';
import { segment } from './segment';
import { flat, paintModel, scene } from './test-scene';
import { contains } from './geometry';
import { DEFAULT_CANVAS, DEFAULT_SETTINGS, type Pixels, type Rgb } from './types';

const table = buildTable();
const image = { blobKey: 'test', crop: [0, 0, 1, 1] as [number, number, number, number], rotation: 0 };
const run = (rgb: Rgb) =>
  build(segment(rgb, DEFAULT_CANVAS, DEFAULT_SETTINGS), DEFAULT_SETTINGS, table, { smoothness: 1, image });
const photo = (width: number, height: number) => {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 0; i < width * height; i++) data[i * 4] = i % 256;
  const src: Pixels = { width, height, data };
  const crop = fillCrop(width, height, 0, DEFAULT_CANVAS, [0.5, 0.5]);
  return prepare(src, crop, 0, 350, { brightness: 0, contrast: 0, saturation: 0 });
};

describe('build', () => {
  const { project } = run(scene());

  it('meets the rules of the data model', () => {
    expect(checkInvariants(project)).toEqual([]);
  });
  it('sorts objects back to front and names them', () => {
    const rank = { background: 0, middle: 1, foreground: 2 };
    const ranks = project.objects.map(o => rank[o.depth]);
    expect(ranks).toEqual([...ranks].sort());
    expect(project.objects[0]!.name).toBe('Background 1');
    expect(project.objects.map(o => o.order)).toEqual(project.objects.map((_, i) => i));
    expect(project.steps).toEqual([]);
  });
  it('gives a single-color photo one object and one shape', () => {
    const { project: p } = run(flat(275, 350));
    expect(p.objects).toHaveLength(1);
    expect(p.shapes).toHaveLength(1);
    expect(checkInvariants(p)).toEqual([]);
  });
  it('accepts tiny and very wide photos', () => {
    for (const rgb of [photo(8, 8), photo(4000, 200)]) expect(checkInvariants(run(rgb).project)).toEqual([]);
  });
  it('keeps the base number off the tones', () => {
    // A tone covers the middle of its object, where the number would otherwise go.
    const model = paintModel(200, 200, (x, y) => [1, Math.hypot(x - 100, y - 100) < 50 ? 7 : 0]);
    const { project: p } = build(model, DEFAULT_SETTINGS, table, { smoothness: 1, image });
    const [base, tone] = p.shapes;
    const { x, y, leader } = base!.label;
    expect(contains(tone!.visible, ...(leader ?? ([x, y] as [number, number])))).toBe(false);
  });
  it('notices a broken project', () => {
    const broken = structuredClone(project);
    const ring = broken.shapes[0]!.visible.rings[0]!;
    for (let i = 0; i < ring.length; i += 2) ring[i] = ring[i]! + 8;
    expect(checkInvariants(broken)).not.toEqual([]);
  });
});

describe('assignMixes', () => {
  const targets = Array.from({ length: 30 }, (_, i) => ({
    lab: toLab(`#${((i * 529 + 17) % 256).toString(16).padStart(2, '0')}${((i * 91) % 256).toString(16).padStart(2, '0')}80`),
    areaMm2: 100,
  }));
  const { mixes, mixOf } = assignMixes(targets, table, 5);

  it('keeps within the mix limit', () => {
    expect(mixes.length).toBeLessThanOrEqual(5);
    expect(mixOf).toHaveLength(30);
    for (const mix of mixes) expect(mix.parts.length).toBeGreaterThanOrEqual(1);
    for (const mix of mixes) expect(mix.parts.length).toBeLessThanOrEqual(3);
  });
  it('reports the worst member of each group', () => {
    targets.forEach((t, i) => {
      const mix = mixes.find(m => m.id === mixOf[i])!;
      const d = Math.hypot(...t.lab.map((v, c) => v - mix.predicted[c]!));
      expect(mix.distance).toBeGreaterThanOrEqual(d - 1e-9);
    });
  });
  it('uses the whole mix budget', () => {
    expect(mixes).toHaveLength(5);
  });
  it('does not claim the paints cannot reach a color just because mixes were shared', () => {
    const reachable = [toLab('#f4f4f4'), toLab('#808080'), toLab('#b23b34')].map(lab => ({ lab, areaMm2: 100 }));
    const shared = assignMixes(reachable, table, 1).mixes[0]!;
    expect(shared.distance).toBeGreaterThan(0.06);
    expect(shared.outOfRange).toBe(false);
  });
  it('says when the paints cannot reach a color', () => {
    expect(assignMixes([{ lab: toLab('#00ff00'), areaMm2: 100 }], table, 5).mixes[0]!.outOfRange).toBe(true);
  });
  it('never asks for less than 1 ml', () => {
    expect(assignMixes([targets[0]!], table, 5).mixes[0]!.millilitres).toBe(1);
  });
});
