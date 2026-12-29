import { cloneModel, normalize, pxPerMm, type Model } from './model';
import { components } from './regions';
import type { Depth, Edit, Id, Point, Settings } from './types';

export type EditResult = { model: Model } | { skipped: string };

const OFF_CANVAS = 'Tap a shape on the canvas.';
const NOT_TOUCHING = 'Pick two different objects that touch.';
const NOT_ACROSS = 'Draw the line all the way across the object.';
const NOTHING = 'Nothing to change here.';
/** Colors closer than this look the same once painted. */
const SAME_COLOR = 0.02;

function pixelAt(m: Model, [x, y]: Point): number | undefined {
  const scale = pxPerMm(m);
  const px = Math.min(m.width - 1, Math.floor(x * scale.x));
  const py = Math.min(m.height - 1, Math.floor(y * scale.y));
  if (x < 0 || y < 0 || x > m.canvas.widthMm || y > m.canvas.heightMm) return undefined;
  return py * m.width + px;
}

/** Pixels within `radiusMm` of the path. */
function stroke(m: Model, path: Point[], radiusMm: number): Uint8Array {
  const scale = pxPerMm(m);
  const out = new Uint8Array(m.width * m.height);
  const rx = radiusMm * scale.x, ry = radiusMm * scale.y;
  path.forEach((point, i) => {
    const from = path[i - 1] ?? point;
    const ax = from[0] * scale.x, ay = from[1] * scale.y;
    const bx = point[0] * scale.x, by = point[1] * scale.y;
    const dx = bx - ax, dy = by - ay;
    const length = dx * dx + dy * dy;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - ry)); y <= Math.min(m.height - 1, Math.max(ay, by) + ry); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - rx)); x <= Math.min(m.width - 1, Math.max(ax, bx) + rx); x++) {
        const cx = x + 0.5, cy = y + 0.5;
        const t = length ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / length)) : 0;
        if (((cx - ax - t * dx) / rx) ** 2 + ((cy - ay - t * dy) / ry) ** 2 <= 1) out[y * m.width + x] = 1;
      }
    }
  });
  return out;
}

function meanColor(m: Model, pick: (p: number) => boolean): [number, number, number] {
  let l = 0, a = 0, b = 0, n = 0;
  for (let p = 0; p < m.object.length; p++) {
    if (!pick(p)) continue;
    l += m.lab[p * 3]!;
    a += m.lab[p * 3 + 1]!;
    b += m.lab[p * 3 + 2]!;
    n++;
  }
  return [l / n, a / n, b / n];
}

const difference = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

/** The end of the given depth is painted nearest. */
function frontOf(m: Model, depth: Depth): number {
  return Math.max(0, ...[...m.objects.values()].filter(o => o.depth === depth).map(o => o.order)) + 1;
}

function setDepth(m: Model, at: Point, depth: Depth): EditResult {
  const p = pixelAt(m, at);
  if (p === undefined) return { skipped: OFF_CANVAS };
  const id = m.object[p]!;
  if (m.objects.get(id)!.depth === depth) return { skipped: NOTHING };
  const out = cloneModel(m);
  Object.assign(out.objects.get(id)!, { depth, order: frontOf(m, depth) });
  return { model: out };
}

function merge(m: Model, a: Point, b: Point, settings: Settings): EditResult {
  const p = pixelAt(m, a), q = pixelAt(m, b);
  if (p === undefined || q === undefined) return { skipped: OFF_CANVAS };
  const keep = m.object[p]!, gone = m.object[q]!;
  if (keep === gone) return { skipped: NOT_TOUCHING };
  const { width, object } = m;
  const touching = object.some(
    (id, i) =>
      (id === keep || id === gone) &&
      [i % width < width - 1 ? object[i + 1] : id, object[i + width] ?? id].some(
        other => other !== id && (other === keep || other === gone),
      ),
  );
  if (!touching) return { skipped: NOT_TOUCHING };

  const out = cloneModel(m);
  const ours = meanColor(m, i => object[i] === keep && !m.tone[i]);
  const theirs = meanColor(m, i => object[i] === gone && !m.tone[i]);
  // The absorbed base keeps its color as a tone, so the picture does not change.
  let tone: Id = 0;
  if (difference(ours, theirs) >= SAME_COLOR) {
    tone = out.nextId++;
    out.kinds.set(tone, theirs[0] < ours[0] ? 'shadow' : 'highlight');
  }
  for (let i = 0; i < object.length; i++) {
    if (object[i] !== gone) continue;
    out.object[i] = keep;
    if (!m.tone[i]) out.tone[i] = tone;
  }
  out.objects.delete(gone);
  return { model: normalize(out, settings) };
}

/** Cuts the object the line runs longest through, if that leaves two paintable parts. */
function split(m: Model, line: Point[], settings: Settings): EditResult {
  if (line.length < 2) return { skipped: NOT_ACROSS };
  const scale = pxPerMm(m);
  const minimum = Math.ceil(settings.minAreaMm2 * scale.x * scale.y);
  // Wide enough that pixels on either side never touch.
  const cut = stroke(m, line, 0.8 / Math.min(scale.x, scale.y));
  const crossed = new Map<Id, number>();
  for (let p = 0; p < cut.length; p++) if (cut[p]) crossed.set(m.object[p]!, (crossed.get(m.object[p]!) ?? 0) + 1);

  for (const [id] of [...crossed].sort((a, b) => b[1] - a[1])) {
    const { width, height } = m;
    const inside = Int32Array.from(m.object, (o, p) => (o !== id ? 0 : cut[p] ? 1 : 2));
    const { labels, count } = components(inside, width, height);
    const sizes = new Int32Array(count);
    for (let p = 0; p < labels.length; p++) if (inside[p] === 2) sizes[labels[p]!]!++;
    const parts = [...sizes.keys()].filter(r => sizes[r]! >= minimum).sort((a, b) => sizes[b]! - sizes[a]!);
    if (parts.length < 2) continue;

    // Grow the parts back over the cut and any crumbs.
    const part = Int32Array.from(labels, (r, p) => (inside[p] === 2 ? parts.indexOf(r) + 1 : 0));
    let edge: number[] = [];
    for (let p = 0; p < part.length; p++) if (part[p]) edge.push(p);
    while (edge.length) {
      const next: number[] = [];
      for (const p of edge) {
        for (const q of [p % width ? p - 1 : -1, p % width < width - 1 ? p + 1 : -1, p - width, p + width]) {
          if (q < 0 || q >= part.length || part[q] || m.object[q] !== id) continue;
          part[q] = part[p]!;
          next.push(q);
        }
      }
      edge = next;
    }

    const out = cloneModel(m);
    const info = m.objects.get(id)!;
    parts.slice(1).forEach((_, i) => {
      const fresh = out.nextId++;
      out.objects.set(fresh, { depth: info.depth, order: info.order + (i + 1) / (parts.length + 1), base: out.nextId++ });
      for (let p = 0; p < part.length; p++) if (part[p] === i + 2) out.object[p] = fresh;
    });
    return { model: normalize(out, settings) };
  }
  return { skipped: NOT_ACROSS };
}

function detail(m: Model, path: Point[], radiusMm: number, amount: -1 | 1, settings: Settings): EditResult {
  const brush = stroke(m, path, radiusMm);
  const out = cloneModel(m);
  let touched = false;

  if (amount === -1) {
    for (let p = 0; p < brush.length; p++) {
      if (!brush[p] || !m.tone[p]) continue;
      out.tone[p] = 0;
      touched = true;
    }
  } else {
    const scale = pxPerMm(m);
    const minimum = Math.ceil(settings.minAreaMm2 * scale.x * scale.y);
    // The finer source regions under the brush, each kept inside its object.
    const ids = new Map<string, number>();
    const key = Int32Array.from(brush, (on, p) => {
      if (!on) return 0;
      const name = `${m.object[p]},${m.fine[p]}`;
      let id = ids.get(name);
      if (id === undefined) ids.set(name, (id = ids.size + 1));
      return id;
    });
    const { labels } = components(key, m.width, m.height);
    const regions = new Map<number, number[]>();
    for (let p = 0; p < brush.length; p++) {
      if (!brush[p]) continue;
      const list = regions.get(labels[p]!);
      if (list) list.push(p);
      else regions.set(labels[p]!, [p]);
    }
    const colors = new Map<string, number[]>();
    for (const pixels of regions.values()) {
      if (pixels.length < minimum) continue;
      const own = new Set(pixels);
      const object = m.object[pixels[0]!]!, tone = m.tone[pixels[0]!]!;
      let around = colors.get(`${object},${tone}`);
      if (!around) {
        around = meanColor(m, p => m.object[p] === object && m.tone[p] === tone);
        colors.set(`${object},${tone}`, around);
      }
      if (difference(meanColor(m, p => own.has(p)), around) < SAME_COLOR) continue;
      const id = out.nextId++;
      out.kinds.set(id, 'detail');
      for (const p of pixels) out.tone[p] = id;
      touched = true;
    }
  }
  if (!touched) return { skipped: NOTHING };

  const model = normalize(out, settings);
  const same = model.tone.every((t, p) => (t === 0) === (m.tone[p] === 0) && (!t || t === m.tone[p]));
  return same ? { skipped: NOTHING } : { model };
}

/** Returns a changed copy of the model, or why there was nothing to do. */
export function applyEdit(m: Model, edit: Edit, settings: Settings): EditResult {
  switch (edit.op) {
    case 'setDepth':
      return setDepth(m, edit.at, edit.depth);
    case 'mergeObjects':
      return merge(m, edit.a, edit.b, settings);
    case 'splitObject':
      return split(m, edit.line, settings);
    case 'detail':
      return detail(m, edit.path, edit.radiusMm, edit.amount, settings);
  }
}
