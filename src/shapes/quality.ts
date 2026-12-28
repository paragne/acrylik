import type { Graph } from './graph';

export interface Quality {
  /** Degrees of direction change per millimetre of object edges. */
  objectTurn: number;
  /** The same for every line. */
  allTurn: number;
  /** 95 percent of edge points are this close to the trace before cleanup. */
  driftP95Mm: number;
  crossings: number;
}

/** The point `steps` further along each of the two directions from every vertex. */
export function ahead(next: Int32Array, steps: number): Int32Array {
  const out = next.slice();
  for (let v = 0; v < next.length / 2; v++) {
    for (let side = 0; side < 2; side++) {
      let previous = v;
      let current = next[2 * v + side]!;
      for (let s = 1; s < steps; s++) {
        const forward = next[2 * current] === previous ? next[2 * current + 1]! : next[2 * current]!;
        previous = current;
        current = forward;
      }
      out[2 * v + side] = current;
    }
  }
  return out;
}

/** Degrees the line turns at each vertex, looking `steps` to each side. */
export function turn(p: Float64Array, next: Int32Array, steps: number): Float64Array {
  const far = ahead(next, steps);
  const out = new Float64Array(next.length / 2);
  for (let v = 0; v < out.length; v++) {
    const i = far[2 * v]!, j = far[2 * v + 1]!;
    const ax = p[2 * v]! - p[2 * i]!, ay = p[2 * v + 1]! - p[2 * i + 1]!;
    const bx = p[2 * j]! - p[2 * v]!, by = p[2 * j + 1]! - p[2 * v + 1]!;
    out[v] = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) * (180 / Math.PI);
  }
  return out;
}

/** Mean direction change per millimetre, leaving out the frame. */
export function jitter(graph: Graph, p: Float64Array, next: Int32Array, pxPerMm: number, only?: Uint8Array): number {
  const steps = Math.max(1, Math.round(pxPerMm));
  const turns = turn(p, next, steps);
  let sum = 0, count = 0;
  for (let v = 0; v < turns.length; v++) {
    const x = p[2 * v]!, y = p[2 * v + 1]!;
    if (x <= 0 || y <= 0 || x >= graph.width || y >= graph.height || (only && !only[v])) continue;
    sum += turns[v]!;
    count++;
  }
  return count ? sum / count : 0;
}

/** 95th percentile distance, in pixels, from the points to the nearest reference vertex. */
export function drift95(p: Float64Array, reference: Graph): number {
  const cell = 8;
  const cells = new Map<number, number[]>();
  const r = reference.position;
  for (let i = 0; i < r.length; i += 2) {
    const key = Math.floor(r[i + 1]! / cell) * 100003 + Math.floor(r[i]! / cell);
    const list = cells.get(key);
    if (list) list.push(i);
    else cells.set(key, [i]);
  }
  const distances: number[] = [];
  const reach = Math.ceil((Math.max(reference.width, reference.height) + 1) / cell);
  for (let i = 0; i < p.length; i += 2) {
    const cx = Math.floor(p[i]! / cell), cy = Math.floor(p[i + 1]! / cell);
    let best = Infinity;
    for (let ring = 0; ring <= reach && best > (ring - 1) * cell; ring++) {
      for (let dy = -ring; dy <= ring; dy++) {
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          for (const j of cells.get((cy + dy) * 100003 + cx + dx) ?? []) {
            best = Math.min(best, Math.hypot(r[j]! - p[i]!, r[j + 1]! - p[i + 1]!));
          }
        }
      }
    }
    distances.push(best);
  }
  distances.sort((a, b) => a - b);
  return distances[Math.floor(distances.length * 0.95)] ?? 0;
}
