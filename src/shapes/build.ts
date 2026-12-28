import type { TableRow } from '../mixing/mixer';
import { bleed, labelPoint, pathArea, without } from './geometry';
import { cloneModel, normalize, type Model } from './model';
import { trace, type Outlines } from './outline';
import type { Quality } from './quality';
import { assignMixes } from './recipes';
import type { Depth, Id, Lab, Path, PaintObject, Project, Settings, Shape } from './types';

const DEPTH_ORDER: Record<Depth, number> = { background: 0, middle: 1, foreground: 2 };
const DEPTH_NAME: Record<Depth, string> = { background: 'Background', middle: 'Middle', foreground: 'Foreground' };
const REPAIRS = 6;

export interface Built {
  project: Project;
  /** The model the outlines came from, after any repairs. */
  model: Model;
  quality: Quality;
}

/** Back to front. */
export function paintOrder(model: Model): Id[] {
  return [...model.objects]
    .sort(([a, x], [b, y]) => DEPTH_ORDER[x.depth] - DEPTH_ORDER[y.depth] || x.order - y.order || a - b)
    .map(([id]) => id);
}

/** Gives an object's pixels to the neighbor it shares the longest edge with. */
function absorb(model: Model, id: Id): void {
  const { object, tone, width } = model;
  const shared = new Map<Id, number>();
  for (let p = 0; p < object.length; p++) {
    if (object[p] !== id) continue;
    for (const q of [p % width ? p - 1 : -1, p % width < width - 1 ? p + 1 : -1, p - width, p + width]) {
      const other = q >= 0 && q < object.length ? object[q]! : id;
      if (other !== id) shared.set(other, (shared.get(other) ?? 0) + 1);
    }
  }
  if (!shared.size) return;
  const target = [...shared].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  for (let p = 0; p < object.length; p++) {
    if (object[p] !== id) continue;
    object[p] = target;
    tone[p] = 0;
  }
}

/** Traces, then merges away anything smoothing left below the minimum area. */
function traceLargeEnough(start: Model, settings: Settings, smoothness: number): { model: Model; outlines: Outlines } {
  let model = start;
  for (let attempt = 0; ; attempt++) {
    const outlines = trace(model, smoothness);
    const tooSmall = (rings: Float32Array[]) => pathArea({ rings }) < settings.minAreaMm2;
    const tones = [...outlines.tones].filter(([, rings]) => tooSmall(rings)).map(([id]) => id);
    const objects =
      model.objects.size > 1 ? [...outlines.objects].filter(([, rings]) => tooSmall(rings)).map(([id]) => id) : [];
    if (attempt >= REPAIRS || (!tones.length && !objects.length)) return { model, outlines };
    const next = cloneModel(model);
    for (let p = 0; p < next.tone.length; p++) if (tones.includes(next.tone[p]!)) next.tone[p] = 0;
    for (const id of objects) absorb(next, id);
    model = normalize(next, settings);
  }
}

/** Mean color of each object's base pixels and of each tone. */
function targets(model: Model): { base: Map<Id, Lab>; tone: Map<Id, Lab> } {
  const mean = (pick: (p: number) => Id) => {
    const sums = new Map<Id, [number, number, number, number]>();
    for (let p = 0; p < model.object.length; p++) {
      const id = pick(p);
      if (!id) continue;
      let sum = sums.get(id);
      if (!sum) sums.set(id, (sum = [0, 0, 0, 0]));
      sum[0] += model.lab[p * 3]!;
      sum[1] += model.lab[p * 3 + 1]!;
      sum[2] += model.lab[p * 3 + 2]!;
      sum[3]++;
    }
    return new Map([...sums].map(([id, [l, a, b, n]]) => [id, [l / n, a / n, b / n] as Lab]));
  };
  // An object covered entirely by tones falls back to all its pixels.
  const whole = mean(p => model.object[p]!);
  const uncovered = mean(p => (model.tone[p] ? 0 : model.object[p]!));
  return { base: new Map([...whole, ...uncovered]), tone: mean(p => model.tone[p]!) };
}

export function build(
  start: Model,
  settings: Settings,
  table: readonly TableRow[],
  options: { smoothness: number; image: Project['image'] },
): Built {
  const { model, outlines } = traceLargeEnough(start, settings, options.smoothness);
  const { canvas } = model;
  const colors = targets(model);
  const order = paintOrder(model);
  const visible = order.map((id): Path => ({ rings: outlines.objects.get(id)! }));
  const tonesOf = new Map<Id, Id[]>();
  for (let p = 0; p < model.tone.length; p++) {
    const tone = model.tone[p]!;
    if (!tone || !outlines.tones.has(tone)) continue;
    const list = tonesOf.get(model.object[p]!) ?? [];
    if (!list.includes(tone)) list.push(tone);
    tonesOf.set(model.object[p]!, list);
  }

  const counts: Record<Depth, number> = { background: 0, middle: 0, foreground: 0 };
  const objects: PaintObject[] = [];
  const drafts: (Omit<Shape, 'mix' | 'label'> & { areaMm2: number })[] = [];
  order.forEach((id, i) => {
    const info = model.objects.get(id)!;
    const toneShapes = (tonesOf.get(id) ?? []).sort((a, b) => a - b);
    objects.push({
      id,
      name: `${DEPTH_NAME[info.depth]} ${++counts[info.depth]}`,
      depth: info.depth,
      order: i,
      baseShape: info.base,
      toneShapes,
    });
    const painted = bleed(visible[i]!, visible.slice(i + 1), settings.bleedMm, canvas);
    drafts.push({
      id: info.base, object: id, kind: 'base', visible: visible[i]!, painted,
      target: colors.base.get(id)!, areaMm2: pathArea(painted),
    });
    for (const tone of toneShapes) {
      const path = { rings: outlines.tones.get(tone)! };
      drafts.push({
        id: tone, object: id, kind: model.kinds.get(tone)!, visible: path, painted: path,
        target: colors.tone.get(tone)!, areaMm2: pathArea(path),
      });
    }
  });

  const { mixes, mixOf } = assignMixes(drafts.map(d => ({ lab: d.target, areaMm2: d.areaMm2 })), table, settings.maxMixes);
  // A base's number belongs where the base still shows, not on one of its tones.
  const uncovered = (shape: Omit<Shape, 'mix' | 'label'>): Path => {
    if (shape.kind !== 'base') return shape.visible;
    const tones = drafts.filter(d => d.object === shape.object && d.kind !== 'base').map(d => d.visible);
    return without(shape.visible, tones) ?? shape.visible;
  };
  const shapes = drafts.map(({ areaMm2, ...shape }, i): Shape => ({
    ...shape,
    mix: mixOf[i]!,
    label: labelPoint(uncovered(shape), canvas),
  }));

  return {
    project: {
      schemaVersion: 1,
      canvas,
      image: options.image,
      settings,
      objects,
      shapes,
      mixes,
      steps: [],
      edits: [],
    },
    model,
    quality: outlines.quality,
  };
}
