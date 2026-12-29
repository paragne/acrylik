import { crossingEdges } from './crossing';
import { buildGraph, loops, type Graph } from './graph';
import { pxPerMm, type Model } from './model';
import { drift95, jitter, turn, type Quality } from './quality';
import { components } from './regions';
import type { Id } from './types';

const STRONG_MM = 0.9;
const WEAK_MM = 3.5;
const CORNER_DEGREES = 50;
const CORNER_CONTRAST = 0.06;
const SOFT_CONTRAST = 0.09;
const ATTEMPTS = 6;

export interface Outlines {
  /** By shape id: millimetres, outer ring first, then holes. */
  tones: Map<Id, Float32Array[]>;
  /** By object id. */
  objects: Map<Id, Float32Array[]>;
  quality: Quality;
}

/** The two neighbors each vertex slides between. At a junction, the straightest pair of branches. */
function slidingPairs(graph: Graph, look: number, strong: Uint8Array): Int32Array {
  const { position: at, neighbors, incident } = graph;
  const walk = (from: number, to: number) => {
    for (let i = 0; i < look && neighbors[to]!.length === 2; i++) {
      const [a, b] = neighbors[to] as [number, number];
      const forward = a !== from ? a : b;
      from = to;
      to = forward;
    }
    return to;
  };
  const out = new Int32Array(neighbors.length * 2);
  neighbors.forEach((all, v) => {
    let options = all;
    if (all.length > 2) {
      // Object edges run straight through where shadow or highlight lines meet them.
      const object = all.filter((_, i) => strong[incident[v]![i]!]);
      if (object.length >= 2) options = object;
    }
    if (options.length === 2) {
      out.set(options, 2 * v);
      return;
    }
    const directions = options.map(u => {
      const end = walk(v, u);
      const dx = at[2 * end]! - at[2 * v]!, dy = at[2 * end + 1]! - at[2 * v + 1]!;
      const length = Math.hypot(dx, dy) + 1e-9;
      return [dx / length, dy / length] as const;
    });
    let best = Infinity;
    for (let i = 0; i < options.length; i++) {
      for (let j = 0; j < i; j++) {
        const dot = directions[i]![0] * directions[j]![0] + directions[i]![1] * directions[j]![1];
        if (dot < best) {
          best = dot;
          out.set([options[i]!, options[j]!], 2 * v);
        }
      }
    }
  });
  return out;
}

/** Keeps frame vertices on the frame. */
function frameKeeper(graph: Graph): (p: Float64Array) => void {
  const { position: at, width, height } = graph;
  const held: number[] = [];
  for (let i = 0; i < at.length; i += 2) {
    if (at[i] === 0 || at[i] === width) held.push(i);
    if (at[i + 1] === 0 || at[i + 1] === height) held.push(i + 1);
  }
  const index = Int32Array.from(held);
  return p => {
    for (let k = 0; k < index.length; k++) p[index[k]!] = at[index[k]!]!;
  };
}

function fixedVertices(graph: Graph, pin?: Uint8Array): Uint8Array {
  const { position: at, width, height } = graph;
  const fixed = pin ? pin.slice() : new Uint8Array(at.length / 2);
  for (let v = 0; v < fixed.length; v++) {
    const x = at[2 * v]!, y = at[2 * v + 1]!;
    if ((x === 0 || x === width) && (y === 0 || y === height)) fixed[v] = 1;
  }
  return fixed;
}

/** Taubin smoothing: removes steps without shrinking shapes. */
function flow(graph: Graph, start: Float64Array, next: Int32Array, iterations: number, pin?: Uint8Array): Float64Array {
  const fixed = fixedVertices(graph, pin);
  const frame = frameKeeper(graph);
  let p = start.slice();
  let q = start.slice();
  for (let it = 0; it < iterations; it++) {
    for (const k of [0.5, -0.52]) {
      for (let v = 0; v < fixed.length; v++) {
        const a = 2 * next[2 * v]!, b = 2 * next[2 * v + 1]!, i = 2 * v;
        if (fixed[v]) {
          q[i] = p[i]!;
          q[i + 1] = p[i + 1]!;
        } else {
          q[i] = p[i]! + k * ((p[a]! + p[b]!) / 2 - p[i]!);
          q[i + 1] = p[i + 1]! + k * ((p[a + 1]! + p[b + 1]!) / 2 - p[i + 1]!);
        }
      }
      frame(q);
      [p, q] = [q, p];
    }
  }
  return p;
}

/** Pulls every line tight like a string, inside a tolerance around the reference. */
function taut(graph: Graph, ref: Float64Array, next: Int32Array, iterations: number, tolerance: Float64Array, pin: Uint8Array): Float64Array {
  const fixed = fixedVertices(graph, pin);
  const frame = frameKeeper(graph);
  let p = ref.slice();
  let q = ref.slice();
  for (let it = 0; it < iterations; it++) {
    for (let v = 0; v < fixed.length; v++) {
      const i = 2 * v;
      if (fixed[v]) {
        q[i] = ref[i]!;
        q[i + 1] = ref[i + 1]!;
        continue;
      }
      const a = 2 * next[i]!, b = 2 * next[i + 1]!;
      let dx = (p[i]! + (p[a]! + p[b]!) / 2) / 2 - ref[i]!;
      let dy = (p[i + 1]! + (p[a + 1]! + p[b + 1]!) / 2) / 2 - ref[i + 1]!;
      const moved = Math.sqrt(dx * dx + dy * dy);
      if (moved > tolerance[v]!) {
        dx *= tolerance[v]! / moved;
        dy *= tolerance[v]! / moved;
      }
      q[i] = ref[i]! + dx;
      q[i + 1] = ref[i + 1]! + dy;
    }
    frame(q);
    [p, q] = [q, p];
    if (it % 16 === 15 && settled(p, q)) break;
  }
  return p;
}

/** No point moved more than a thousandth of a pixel in the last step. */
function settled(a: Float64Array, b: Float64Array): boolean {
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i]! - b[i]!) > 1e-3) return false;
  return true;
}

function spread(values: Float64Array, next: Int32Array, times: number): Float64Array {
  let a = values.slice();
  let b = values.slice();
  for (let t = 0; t < times; t++) {
    for (let v = 0; v < a.length; v++) b[v] = (a[v]! + a[next[2 * v]!]! + a[next[2 * v + 1]!]!) / 3;
    [a, b] = [b, a];
  }
  return a;
}

/** Traces the shared edges once and smooths them, so neighbors can never gap or overlap. */
export function trace(model: Model, smoothness = 1): Outlines {
  const { width, height } = model;
  const scale = pxPerMm(model);
  const ppm = (scale.x + scale.y) / 2;

  const key = new Int32Array(width * height);
  const ids = new Map<string, number>();
  for (let p = 0; p < key.length; p++) {
    const name = `${model.object[p]},${model.tone[p]}`;
    let id = ids.get(name);
    if (id === undefined) ids.set(name, (id = ids.size));
    key[p] = id;
  }
  const { labels, count } = components(key, width, height);
  const object = new Int32Array(count);
  const tone = new Int32Array(count);
  const area = new Float64Array(count);
  const sums = Array.from({ length: count }, () => [0, 0, 0]);
  for (let p = 0; p < labels.length; p++) {
    const r = labels[p]!;
    object[r] = model.object[p]!;
    tone[r] = model.tone[p]!;
    area[r]!++;
    for (let c = 0; c < 3; c++) sums[r]![c]! += model.lab[p * 3 + c]!;
  }
  sums.forEach((sum, r) => sum.forEach((v, c) => (sum[c] = v / area[r]!)));

  const graph = buildGraph(labels, width, height);
  const vertices = graph.neighbors.length;
  const strong = Uint8Array.from(graph.edges, e => (e.right >= 0 && object[e.left] !== object[e.right] ? 1 : 0));
  const next = slidingPairs(graph, Math.max(3, Math.floor(3 * ppm)), strong);

  // Color difference across the lines at each vertex.
  const contrast = new Float64Array(vertices);
  const small = new Float64Array(vertices).fill(1e9);
  const onObject = new Uint8Array(vertices);
  graph.edges.forEach((e, i) => {
    const l = sums[e.left]!;
    const r = e.right >= 0 ? sums[e.right]! : undefined;
    const difference = r ? Math.hypot(l[0]! - r[0]!, l[1]! - r[1]!, l[2]! - r[2]!) : 0;
    const size = Math.sqrt(Math.min(area[e.left]!, e.right >= 0 ? area[e.right]! : Infinity));
    for (const v of [e.a, e.b]) {
      contrast[v] = Math.max(contrast[v]!, difference);
      small[v] = Math.min(small[v]!, size);
      if (strong[i]) onObject[v] = 1;
    }
  });

  // Real corners are held: sharp, locally the sharpest, and with clear color contrast.
  const look = Math.max(3, Math.floor(4 * ppm));
  const turns = turn(flow(graph, graph.position, next, Math.floor(15 * ppm * ppm)), next, look);
  const local = turns.slice();
  for (let v = 0; v < vertices; v++) {
    for (let side = 0; side < 2; side++) {
      let previous = v;
      let current = next[2 * v + side]!;
      for (let s = 0; s < look; s++) {
        local[v] = Math.max(local[v]!, turns[current]!);
        const forward = next[2 * current] === previous ? next[2 * current + 1]! : next[2 * current]!;
        previous = current;
        current = forward;
      }
    }
  }
  const pin = Uint8Array.from(turns, (t, v) =>
    t > CORNER_DEGREES && t >= local[v]! - 1e-9 && contrast[v]! > CORNER_CONTRAST ? 1 : 0,
  );

  let tolerance: Float64Array = Float64Array.from(contrast, (c, v) => {
    const soft = Math.min(1, Math.max(0, 1 - c / SOFT_CONTRAST));
    return Math.min((STRONG_MM + (WEAK_MM - STRONG_MM) * soft) * ppm * smoothness, 0.09 * small[v]!);
  });
  tolerance = spread(tolerance, next, Math.floor(6 * ppm));

  let factor: Float64Array = new Float64Array(vertices).fill(1);
  const start = flow(graph, graph.position, next, 8);
  let p = start;
  let bad: number[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const limit = tolerance.map((t, v) => t * factor[v]!);
    p = taut(graph, start, next, Math.floor(120 * ppm * ppm), limit, pin);
    p = flow(graph, p, next, Math.floor(8 * ppm * ppm), pin);
    bad = crossingEdges(graph, p);
    if (!bad.length) break;
    // Tighten only around a conflict.
    const regions = new Set(bad.flatMap(i => [graph.edges[i]!.left, graph.edges[i]!.right]));
    for (const e of graph.edges) {
      if (regions.has(e.left) || (e.right >= 0 && regions.has(e.right))) {
        factor[e.a]! *= 0.5;
        factor[e.b]! *= 0.5;
      }
    }
    const spreadFactor = spread(factor, next, Math.floor(4 * ppm));
    factor = factor.map((f, v) => Math.min(f, spreadFactor[v]!));
  }
  // Last resort: the raw cracks cannot cross.
  while (bad.length) {
    for (const i of bad) {
      for (const v of [graph.edges[i]!.a, graph.edges[i]!.b]) {
        for (const u of [v, ...graph.neighbors[v]!]) p.set(graph.position.subarray(2 * u, 2 * u + 2), 2 * u);
      }
    }
    const again = crossingEdges(graph, p);
    if (again.length === bad.length && again.every((e, i) => e === bad[i])) break;
    bad = again;
  }

  const ring = (loop: number[]) => {
    const out = new Float32Array(loop.length * 2);
    loop.forEach((v, i) => {
      out[2 * i] = p[2 * v]! / scale.x;
      out[2 * i + 1] = p[2 * v + 1]! / scale.y;
    });
    return out;
  };
  const signedArea = (r: Float32Array) => {
    let sum = 0;
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      sum += r[i]! * r[j + 1]! - r[j]! * r[i + 1]!;
    }
    return sum / 2;
  };
  const rings = (groupOf: (region: number) => Id) => {
    const directed = new Map<Id, [number, number][]>();
    const add = (group: Id, a: number, b: number) => {
      let list = directed.get(group);
      if (!list) directed.set(group, (list = []));
      list.push([a, b]);
    };
    for (const e of graph.edges) {
      const left = groupOf(e.left);
      const right = e.right >= 0 ? groupOf(e.right) : 0;
      if (left === right) continue;
      if (left) add(left, e.a, e.b);
      if (right) add(right, e.b, e.a);
    }
    return new Map(
      [...directed].map(([id, list]) => [id, loops(graph, list).map(ring).sort((a, b) => signedArea(b) - signedArea(a))]),
    );
  };

  const reference = model.raw ? buildGraph(model.raw, width, height) : buildGraph(labels, width, height);
  return {
    tones: rings(r => tone[r]!),
    objects: rings(r => object[r]!),
    quality: {
      objectTurn: jitter(graph, p, next, ppm, onObject),
      allTurn: jitter(graph, p, next, ppm),
      driftP95Mm: drift95(p, reference) / ppm,
      crossings: bad.length,
    },
  };
}
