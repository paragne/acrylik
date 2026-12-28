/** The crack lines between differently labelled pixels, shared by both sides. */
export interface Graph {
  /** x, y per vertex, in pixels. */
  position: Float64Array;
  neighbors: number[][];
  /** Undirected edges. `right` is -1 on the frame. */
  edges: { a: number; b: number; left: number; right: number }[];
  /** For each vertex, the edge index to each entry of `neighbors`. */
  incident: number[][];
  width: number;
  height: number;
}

export function buildGraph(labels: Int32Array, width: number, height: number): Graph {
  const W = width + 1;
  const vertexAt = new Int32Array(W * (height + 1)).fill(-1);
  const coordinates: number[] = [];
  const neighbors: number[][] = [];
  const incident: number[][] = [];
  const edges: Graph['edges'] = [];
  const vertex = (x: number, y: number) => {
    let v = vertexAt[y * W + x]!;
    if (v < 0) {
      v = vertexAt[y * W + x] = neighbors.length;
      coordinates.push(x, y);
      neighbors.push([]);
      incident.push([]);
    }
    return v;
  };
  // Each edge is stored once, directed so that `left` is on the inner side of its clockwise loop.
  const add = (x0: number, y0: number, x1: number, y1: number, left: number, right: number) => {
    const a = vertex(x0, y0), b = vertex(x1, y1);
    neighbors[a]!.push(b);
    neighbors[b]!.push(a);
    incident[a]!.push(edges.length);
    incident[b]!.push(edges.length);
    edges.push({ a, b, left, right });
  };
  for (let y = 0; y <= height; y++) {
    for (let x = 0; x < width; x++) {
      const above = y > 0 ? labels[(y - 1) * width + x]! : -1;
      const below = y < height ? labels[y * width + x]! : -1;
      if (above === below) continue;
      if (below >= 0) add(x, y, x + 1, y, below, above);
      else add(x + 1, y, x, y, above, below);
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x <= width; x++) {
      const west = x > 0 ? labels[y * width + x - 1]! : -1;
      const east = x < width ? labels[y * width + x]! : -1;
      if (west === east) continue;
      if (west >= 0) add(x, y, x, y + 1, west, east);
      else add(x, y + 1, x, y, east, west);
    }
  }
  return { position: Float64Array.from(coordinates), neighbors, edges, incident, width, height };
}

/** Closed loops of vertices around the given directed edges. Touching corners stay separate. */
export function loops(graph: Graph, directed: [number, number][]): number[][] {
  const next = new Map<number, number[]>();
  for (const [a, b] of directed) {
    const list = next.get(a);
    if (list) list.push(b);
    else next.set(a, [b]);
  }
  const at = graph.position;
  const out: number[][] = [];
  while (next.size) {
    const start = next.keys().next().value!;
    const ring: number[] = [];
    let v = start;
    let previous = -1;
    for (let choices = next.get(v); choices; choices = next.get(v)) {
      if (choices.length > 1 && previous >= 0) {
        const ix = at[2 * v]! - at[2 * previous]!, iy = at[2 * v + 1]! - at[2 * previous + 1]!;
        const cross = (u: number) => ix * (at[2 * u + 1]! - at[2 * v + 1]!) - iy * (at[2 * u]! - at[2 * v]!);
        choices.sort((p, q) => cross(q) - cross(p));
      }
      const u = choices.shift()!;
      if (!choices.length) next.delete(v);
      ring.push(v);
      previous = v;
      v = u;
      if (v === start && !next.has(v)) break;
    }
    out.push(ring);
  }
  return out;
}
