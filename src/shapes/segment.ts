import { oklabImage, toPaintRange } from './color';
import { bilateral } from './filter';
import { mergeRegions } from './merge';
import { majority, normalize, type Model, type ObjectInfo } from './model';
import { enforceWidth, regularize } from './morphology';
import { components, quantize } from './regions';
import type { Canvas, Depth, Id, Rgb, Settings } from './types';

const OBJECT_EDGE_MM = 3;
const TONE_EDGE_MM = 1.8;
const OBJECT_LIGHTNESS = 0.45;
const FLAT = 0.02;
const TONE_STEP = 0.045;
const SAME_AS_BASE = 0.02;
const IDENTICAL = 0.005;

/** Splits a photo into objects and their tones. */
export function segment(image: Rgb, canvas: Canvas, settings: Settings): Model {
  const { width, height, rgb } = image;
  const pixels = width * height;
  const smooth = toPaintRange(oklabImage(bilateral(rgb, width, height), width, height));
  const lab = toPaintRange(oklabImage(rgb, width, height));

  const scale = Math.max(width, height) / Math.max(canvas.widthMm, canvas.heightMm);
  const minimum = Math.ceil(settings.minAreaMm2 * scale * scale);
  const radius = Math.max(1, Math.round((settings.minWidthMm * scale) / 2));

  const merge = (labels: Int32Array, minPixels: number, extra: { group?: Int32Array; target?: number; w?: number; same?: number } = {}) =>
    mergeRegions(labels, smooth, width, height, {
      lightnessWeight: extra.w ?? 1,
      minPixels,
      ...(extra.target !== undefined && { target: extra.target }),
      ...(extra.group && { group: extra.group }),
      ...(extra.same !== undefined && { sameWithin: extra.same }),
    });
  const split = (labels: Int32Array) => components(labels, width, height).labels;

  const fine = merge(split(quantize(smooth)), minimum * 0.5);
  let object = merge(fine, minimum * 6, { w: OBJECT_LIGHTNESS, target: settings.maxObjects });
  // A removed thin line must not leave one surface split in two.
  object = merge(split(enforceWidth(object, width, height, radius * 2)), minimum * 6, { same: IDENTICAL });

  // Tones inside each object, by distance from its median lightness.
  const lightness = new Map<number, number[]>();
  for (let p = 0; p < pixels; p++) {
    let list = lightness.get(object[p]!);
    if (!list) lightness.set(object[p]!, (list = []));
    list.push(smooth[p * 3]!);
  }
  const limits = new Map<number, [number, number]>();
  for (const [id, list] of lightness) {
    const mean = list.reduce((s, v) => s + v, 0) / list.length;
    const spread = Math.sqrt(list.reduce((s, v) => s + (v - mean) ** 2, 0) / list.length);
    if (spread < FLAT) continue;
    list.sort((a, b) => a - b);
    const median = list[list.length >> 1]!;
    const step = Math.max(TONE_STEP, 0.75 * spread);
    limits.set(id, [median - step, median + step]);
  }
  const level = new Int32Array(pixels);
  for (let p = 0; p < pixels; p++) {
    const limit = limits.get(object[p]!);
    if (limit) level[p] = smooth[p * 3]! < limit[0] ? 1 : smooth[p * 3]! > limit[1] ? 2 : 0;
  }
  const combined = (a: Int32Array, b: Int32Array) => {
    const factor = pixels + 1;
    const ids = new Map<number, number>();
    const key = new Int32Array(pixels);
    for (let p = 0; p < pixels; p++) {
      const name = a[p]! * factor + b[p]!;
      let id = ids.get(name);
      if (id === undefined) ids.set(name, (id = ids.size));
      key[p] = id;
    }
    return split(key);
  };
  let joint = merge(combined(object, level), minimum, { group: object });
  joint = merge(split(enforceWidth(joint, width, height, radius, object)), minimum, { group: object });

  const raw = joint;

  // Smooth the object edges first, then fit the tone shapes inside them.
  object = merge(split(regularize(object, width, height, OBJECT_EDGE_MM * scale)), minimum * 4);
  joint = merge(combined(joint, object), minimum, { group: object });
  const inside = (labels: Int32Array) => split(regularize(labels, width, height, TONE_EDGE_MM * scale, object));
  joint = merge(inside(joint), minimum, { group: object });
  joint = merge(inside(joint), minimum * 1.4, { group: object });

  return normalize({ ...assemble(width, height, canvas, lab, fine, object, joint), raw }, settings);
}

/** Names the base of each object, marks shadows and highlights, and guesses depth. */
function assemble(
  width: number,
  height: number,
  canvas: Canvas,
  lab: Float32Array,
  fine: Int32Array,
  object: Int32Array,
  joint: Int32Array,
): Model {
  const owner = majority(joint, object);
  const sums = owner.value.map(() => [0, 0, 0]);
  for (let p = 0; p < joint.length; p++) {
    const sum = sums[joint[p]!]!;
    for (let c = 0; c < 3; c++) sum[c]! += lab[p * 3 + c]!;
  }
  const mean = (r: number) => sums[r]!.map(v => v / owner.size[r]!);

  const base = new Map<number, number>();
  owner.value.forEach((o, r) => {
    const current = base.get(o);
    if (current === undefined || owner.size[r]! > owner.size[current]!) base.set(o, r);
  });

  let nextId = 1;
  const kinds: Model['kinds'] = new Map();
  const toneOf: Id[] = owner.value.map((o, r) => {
    const b = base.get(o)!;
    if (r === b) return 0;
    const m = mean(r), n = mean(b);
    if (Math.hypot(m[0]! - n[0]!, m[1]! - n[1]!, m[2]! - n[2]!) < SAME_AS_BASE) return 0;
    const id = nextId++;
    kinds.set(id, m[0]! < n[0]! ? 'shadow' : 'highlight');
    return id;
  });

  const depths = guessDepth(width, height, object);
  const objectId = new Map(depths.map(({ label }) => [label, nextId++]));
  const objects = new Map<Id, ObjectInfo>(
    depths.map(({ label, depth }, order) => [objectId.get(label)!, { depth, order, base: nextId++ }]),
  );

  return {
    width, height, canvas, lab, fine,
    object: object.map(o => objectId.get(o)!),
    tone: joint.map(r => toneOf[r]!),
    kinds, objects, nextId,
  };
}

/** Objects along the top and sides are far; low, central ones are near. Returns back to front. */
function guessDepth(width: number, height: number, object: Int32Array): { label: number; depth: Depth }[] {
  const stats = new Map<number, { area: number; y: number; border: number; bottom: number }>();
  for (let p = 0; p < object.length; p++) {
    const x = p % width, y = (p - x) / width;
    let s = stats.get(object[p]!);
    if (!s) stats.set(object[p]!, (s = { area: 0, y: 0, border: 0, bottom: 0 }));
    s.area++;
    s.y += y;
    if (y === 0) s.border++;
    if (x === 0) s.border++;
    if (x === width - 1) s.border++;
    if (y === height - 1) s.bottom++;
  }
  const far = [...stats]
    .map(([label, s]) => ({
      label,
      score:
        (s.border / (2 * height + width)) * 2 +
        (s.area / object.length) * 0.8 -
        (s.y / s.area / height) * 0.6 -
        (s.bottom / width) * 0.2,
    }))
    .sort((a, b) => b.score - a.score || a.label - b.label);
  const n = far.length;
  return far.map(({ label }, i) => ({
    label,
    depth: i < Math.max(1, Math.floor(n / 3)) ? 'background' : i < Math.max(2, Math.floor((2 * n) / 3)) ? 'middle' : 'foreground',
  }));
}

