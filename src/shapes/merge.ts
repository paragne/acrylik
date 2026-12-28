import { MinHeap } from './heap';

export interface MergeOptions {
  lightnessWeight: number;
  /** Regions smaller than this are always merged. */
  minPixels: number;
  /** Keep merging the most similar neighbors until this many regions remain. */
  target?: number;
  /** Neighbors no further apart than this are one region. */
  sameWithin?: number;
  /** Pixels in different groups are never joined. */
  group?: Int32Array;
}

const CHROMA_WEIGHT = 1.6;

/** Joins neighboring regions. A label must be one region within one group. */
export function mergeRegions(
  labels: Int32Array,
  lab: Float32Array,
  width: number,
  height: number,
  { lightnessWeight, minPixels, target, sameWithin, group }: MergeOptions,
): Int32Array {
  const index = new Map<number, number>();
  const region = new Int32Array(labels.length);
  const area: number[] = [];
  const sum: [number, number, number][] = [];
  for (let p = 0; p < labels.length; p++) {
    let r = index.get(labels[p]!);
    if (r === undefined) {
      r = area.length;
      index.set(labels[p]!, r);
      area.push(0);
      sum.push([0, 0, 0]);
    }
    region[p] = r;
    area[r]!++;
    const s = sum[r]!;
    s[0] += lab[p * 3]!;
    s[1] += lab[p * 3 + 1]!;
    s[2] += lab[p * 3 + 2]!;
  }

  const neighbors = area.map(() => new Set<number>());
  const touch = (p: number, q: number) => {
    const a = region[p]!, b = region[q]!;
    if (a === b || (group && group[p] !== group[q])) return;
    neighbors[a]!.add(b);
    neighbors[b]!.add(a);
  };
  for (let p = 0; p < labels.length; p++) {
    if (p % width < width - 1) touch(p, p + 1);
    if (p < (height - 1) * width) touch(p, p + width);
  }

  const parent = area.map((_, i) => i);
  const version = area.map(() => 0);
  let count = area.length;
  const distance = (a: number, b: number) => {
    const u = sum[a]!, v = sum[b]!, m = area[a]!, n = area[b]!;
    const dl = (u[0] / m - v[0] / n) * lightnessWeight;
    const da = (u[1] / m - v[1] / n) * CHROMA_WEIGHT;
    const db = (u[2] / m - v[2] / n) * CHROMA_WEIGHT;
    return Math.sqrt(dl * dl + da * da + db * db);
  };
  /** Region b is absorbed into a. */
  const join = (a: number, b: number) => {
    area[a]! += area[b]!;
    for (const c of [0, 1, 2] as const) sum[a]![c] += sum[b]![c];
    parent[b] = a;
    version[a]!++;
    version[b]!++;
    count--;
    for (const n of neighbors[b]!) {
      neighbors[n]!.delete(b);
      if (n !== a) {
        neighbors[n]!.add(a);
        neighbors[a]!.add(n);
      }
    }
    neighbors[b]!.clear();
  };

  const small = new MinHeap<[number, number]>();
  const queueSmall = (a: number) => {
    if (area[a]! < minPixels && neighbors[a]!.size) small.push(area[a]!, [a, version[a]!]);
  };
  area.forEach((_, a) => queueSmall(a));
  for (let next = small.pop(); next; next = small.pop()) {
    const [a, seen] = next.value;
    if (version[a] !== seen || !neighbors[a]!.size) continue;
    let best = -1, bestDistance = Infinity;
    for (const n of neighbors[a]!) {
      const d = distance(a, n);
      if (d < bestDistance) {
        best = n;
        bestDistance = d;
      }
    }
    join(best, a);
    queueSmall(best);
  }

  if (sameWithin !== undefined) {
    for (let a = 0; a < area.length; a++) {
      if (parent[a] !== a) continue;
      for (let joined = true; joined;) {
        joined = false;
        for (const n of neighbors[a]!) {
          if (distance(a, n) <= sameWithin) {
            join(a, n);
            joined = true;
            break;
          }
        }
      }
    }
  }

  if (target !== undefined && count > target) {
    const pairs = new MinHeap<[number, number, number, number]>();
    const queuePair = (a: number, b: number) =>
      pairs.push(
        distance(a, b) * Math.sqrt(Math.min(area[a]!, area[b]!) / labels.length) ** 0.35,
        [a, b, version[a]!, version[b]!],
      );
    neighbors.forEach((set, a) => {
      for (const b of set) if (a < b) queuePair(a, b);
    });
    while (count > target) {
      const next = pairs.pop();
      if (!next) break;
      const [a, b, seenA, seenB] = next.value;
      if (version[a] !== seenA || version[b] !== seenB) continue;
      join(a, b);
      for (const n of neighbors[a]!) queuePair(a, n);
    }
  }

  const id = new Map<number, number>();
  const out = new Int32Array(labels.length);
  for (let p = 0; p < labels.length; p++) {
    let r = region[p]!;
    while (parent[r] !== r) r = parent[r] = parent[parent[r]!]!;
    let n = id.get(r);
    if (n === undefined) id.set(r, (n = id.size));
    out[p] = n;
  }
  return out;
}
