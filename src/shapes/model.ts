import { mergeRegions } from './merge';
import { enforceWidth } from './morphology';
import { components } from './regions';
import type { Canvas, Depth, Id, Settings, Shape } from './types';

export interface ObjectInfo {
  depth: Depth;
  order: number;
  /** Id of the base shape, which covers the whole object. */
  base: Id;
}

/** The painting as pixels. Edits change this; outlines are traced from it. */
export interface Model {
  width: number;
  height: number;
  canvas: Canvas;
  /** OKLab in the paint range, not smoothed: used for target colors. */
  lab: Float32Array;
  /** Regions before the edges were cleaned up, to measure how far lines moved. */
  raw?: Int32Array;
  /** Small source regions, for raising detail. */
  fine: Int32Array;
  object: Int32Array;
  /** Shadow, highlight or detail shape id per pixel; 0 where only the base shows. */
  tone: Int32Array;
  kinds: Map<Id, Exclude<Shape['kind'], 'base'>>;
  objects: Map<Id, ObjectInfo>;
  nextId: Id;
}

export function pxPerMm(m: Model): { x: number; y: number } {
  return { x: m.width / m.canvas.widthMm, y: m.height / m.canvas.heightMm };
}

export function cloneModel(m: Model): Model {
  return {
    ...m,
    object: m.object.slice(),
    tone: m.tone.slice(),
    kinds: new Map(m.kinds),
    objects: new Map([...m.objects].map(([id, info]) => [id, { ...info }])),
  };
}

export function toneRegions(m: Model): { tone: Id; object: Id; pixels: number }[] {
  const found = new Map<Id, { tone: Id; object: Id; pixels: number }>();
  for (let p = 0; p < m.tone.length; p++) {
    const tone = m.tone[p]!;
    if (!tone) continue;
    let region = found.get(tone);
    if (!region) found.set(tone, (region = { tone, object: m.object[p]!, pixels: 0 }));
    region.pixels++;
  }
  return [...found.values()];
}

/** For each region, the value of `source` that most of its pixels have. */
export function majority(regions: Int32Array, source: Int32Array): { value: number[]; size: number[] } {
  const counts: Map<number, number>[] = [];
  const size: number[] = [];
  for (let p = 0; p < regions.length; p++) {
    const r = regions[p]!;
    const map = (counts[r] ??= new Map());
    map.set(source[p]!, (map.get(source[p]!) ?? 0) + 1);
    size[r] = (size[r] ?? 0) + 1;
  }
  const value = counts.map(map => [...map].reduce((a, b) => (b[1] > a[1] ? b : a))[0]);
  return { value, size };
}

function minPixels(m: Model, settings: Settings): number {
  const scale = pxPerMm(m);
  return Math.ceil(settings.minAreaMm2 * scale.x * scale.y);
}

function brushRadius(m: Model, settings: Settings): number {
  const scale = pxPerMm(m);
  return Math.max(1, Math.round((settings.minWidthMm * Math.min(scale.x, scale.y)) / 2));
}

/** Restores the rules after a change: connected objects and tones, none too small or thin. */
export function normalize(m: Model, settings: Settings): Model {
  const { width, height } = m;
  const out = cloneModel(m);
  const minimum = minPixels(m, settings);

  // Objects: every connected area is one object; small ones join a neighbor.
  const regions = mergeRegions(components(m.object, width, height).labels, m.lab, width, height, {
    lightnessWeight: 1,
    minPixels: minimum,
  });
  const owners = majority(regions, m.object);
  const objectOf: Id[] = [];
  const objects = new Map<Id, ObjectInfo>();
  owners.value
    .map((_, r) => r)
    .sort((a, b) => owners.size[b]! - owners.size[a]!)
    .forEach(r => {
      const source = owners.value[r]!;
      const info = m.objects.get(source)!;
      if (!objects.has(source)) {
        objectOf[r] = source;
        objects.set(source, { ...info });
      } else {
        const id = out.nextId++;
        objectOf[r] = id;
        objects.set(id, { depth: info.depth, order: info.order + 0.5, base: out.nextId++ });
      }
    });
  for (let p = 0; p < regions.length; p++) out.object[p] = objectOf[regions[p]!]!;
  out.objects = objects;

  // Tones: the same inside each object.
  const key = new Int32Array(out.object.length);
  const combine = () => {
    const ids = new Map<string, number>();
    for (let p = 0; p < key.length; p++) {
      const name = `${out.object[p]},${out.tone[p]}`;
      let id = ids.get(name);
      if (id === undefined) ids.set(name, (id = ids.size));
      key[p] = id;
    }
    return components(key, width, height).labels;
  };
  const widened = enforceWidth(combine(), width, height, brushRadius(m, settings), out.object);
  const source = majority(widened, out.tone);
  for (let p = 0; p < widened.length; p++) out.tone[p] = source.value[widened[p]!]!;

  const merged = mergeRegions(combine(), m.lab, width, height, {
    lightnessWeight: 1,
    minPixels: minimum,
    group: out.object,
  });
  const tones = majority(merged, out.tone);
  const used = new Set<Id>();
  const toneOf: Id[] = [];
  const kinds: Model['kinds'] = new Map();
  tones.value
    .map((_, r) => r)
    .sort((a, b) => tones.size[b]! - tones.size[a]!)
    .forEach(r => {
      const tone = tones.value[r]!;
      if (!tone) {
        toneOf[r] = 0;
        return;
      }
      const id = used.has(tone) ? out.nextId++ : tone;
      used.add(id);
      kinds.set(id, m.kinds.get(tone)!);
      toneOf[r] = id;
    });
  for (let p = 0; p < merged.length; p++) out.tone[p] = toneOf[merged[p]!]!;
  out.kinds = kinds;
  return out;
}
