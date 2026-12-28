import type { Graph } from './graph';

const CELL = 4;

/** Edges that touch or cross another edge they do not share a vertex with. */
export function crossingEdges(graph: Graph, p: Float64Array): number[] {
  const cells = new Map<number, number[]>();
  const found = new Set<number>();
  const side = (a: number, b: number, c: number) =>
    (p[2 * b]! - p[2 * a]!) * (p[2 * c + 1]! - p[2 * a + 1]!) - (p[2 * b + 1]! - p[2 * a + 1]!) * (p[2 * c]! - p[2 * a]!);
  const within = (a: number, b: number, c: number) =>
    [0, 1].every(k => {
      const u = p[2 * a + k]!, v = p[2 * b + k]!, w = p[2 * c + k]!;
      return w >= Math.min(u, v) && w <= Math.max(u, v);
    });
  const touch = (a: number, b: number, c: number, d: number) => {
    const s = side(a, b, c), t = side(a, b, d), u = side(c, d, a), v = side(c, d, b);
    if (((s > 0 && t < 0) || (s < 0 && t > 0)) && ((u > 0 && v < 0) || (u < 0 && v > 0))) return true;
    return (s === 0 && within(a, b, c)) || (t === 0 && within(a, b, d)) || (u === 0 && within(c, d, a)) || (v === 0 && within(c, d, b));
  };

  graph.edges.forEach(({ a, b }, i) => {
    const x0 = Math.floor(Math.min(p[2 * a]!, p[2 * b]!) / CELL), x1 = Math.floor(Math.max(p[2 * a]!, p[2 * b]!) / CELL);
    const y0 = Math.floor(Math.min(p[2 * a + 1]!, p[2 * b + 1]!) / CELL), y1 = Math.floor(Math.max(p[2 * a + 1]!, p[2 * b + 1]!) / CELL);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const key = y * 100003 + x;
        let list = cells.get(key);
        if (!list) cells.set(key, (list = []));
        for (const j of list) {
          const other = graph.edges[j]!;
          if (other.a === a || other.a === b || other.b === a || other.b === b) continue;
          if (touch(a, b, other.a, other.b)) found.add(i).add(j);
        }
        list.push(i);
      }
    }
  });
  return [...found];
}
