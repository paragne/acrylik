import { differenceD, EndType, FillRule, inflatePathsD, intersectD, JoinType, unionD, type PathsD } from 'clipper2-ts';
import { MinHeap } from './heap';
import type { Canvas, Label, Path } from './types';

/** Half of the 2 mm number height, with a little room. */
const LABEL_CLEARANCE_MM = 1.4;
const PRECISION = 3;

export function ringArea(ring: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length;
    sum += ring[i]! * ring[j + 1]! - ring[j]! * ring[i + 1]!;
  }
  return sum / 2;
}

/** Square millimetres; holes are wound the other way, so they subtract. */
export function pathArea(path: Path): number {
  return Math.abs(path.rings.reduce((sum, ring) => sum + ringArea(ring), 0));
}

export function contains(path: Path, x: number, y: number): boolean {
  let inside = false;
  for (const ring of path.rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const xi = ring[i]!, yi = ring[i + 1]!, xj = ring[j]!, yj = ring[j + 1]!;
      if (yi > y !== yj > y && x < xi + ((y - yi) / (yj - yi)) * (xj - xi)) inside = !inside;
    }
  }
  return inside;
}

/** Distance to the nearest edge, negative outside. */
function clearance(path: Path, x: number, y: number): number {
  let best = Infinity;
  for (const ring of path.rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const ax = ring[j]!, ay = ring[j + 1]!;
      const dx = ring[i]! - ax, dy = ring[i + 1]! - ay;
      const length = dx * dx + dy * dy;
      const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
      best = Math.min(best, (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2);
    }
  }
  return (contains(path, x, y) ? 1 : -1) * Math.sqrt(best);
}

const toClipper = (path: Path): PathsD =>
  path.rings.map(ring => Array.from({ length: ring.length / 2 }, (_, i) => ({ x: ring[2 * i]!, y: ring[2 * i + 1]! })));

/** The visible area plus up to `mm` under objects painted later. */
export function bleed(visible: Path, later: readonly Path[], mm: number, canvas: Canvas): Path {
  if (!later.length || mm <= 0) return { rings: visible.rings };
  const own = toClipper(visible);
  const grown = inflatePathsD(own, mm, JoinType.Round, EndType.Polygon, 2, PRECISION);
  const under = intersectD(grown, later.flatMap(toClipper), FillRule.NonZero, PRECISION);
  if (!under.length) return { rings: visible.rings };
  const rings = unionD(own, under, FillRule.NonZero, PRECISION).map(points =>
    Float32Array.from(
      points.flatMap(p => [
        Math.min(canvas.widthMm, Math.max(0, p.x)),
        Math.min(canvas.heightMm, Math.max(0, p.y)),
      ]),
    ),
  );
  // Keep the piece that holds the shape, with its holes; loose additions are dropped.
  const outer = rings.reduce((a, b) => (ringArea(b) > ringArea(a) ? b : a));
  const holes = rings.filter(r => ringArea(r) < 0 && contains({ rings: [outer] }, r[0]!, r[1]!));
  return { rings: [outer, ...holes] };
}

/** The largest piece of `path` left after taking the others away, or undefined if nothing is. */
export function without(path: Path, others: readonly Path[]): Path | undefined {
  if (!others.length) return path;
  const rings = differenceD(toClipper(path), others.flatMap(toClipper), FillRule.NonZero, PRECISION).map(points =>
    Float32Array.from(points.flatMap(p => [p.x, p.y])),
  );
  if (!rings.length) return undefined;
  const outer = rings.reduce((a, b) => (ringArea(b) > ringArea(a) ? b : a));
  return { rings: [outer, ...rings.filter(r => ringArea(r) < 0 && contains({ rings: [outer] }, r[0]!, r[1]!))] };
}

/** The point farthest from any edge. */
function pole(path: Path): { x: number; y: number; distance: number } {
  const outer = path.rings[0]!;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < outer.length; i += 2) {
    minX = Math.min(minX, outer[i]!);
    maxX = Math.max(maxX, outer[i]!);
    minY = Math.min(minY, outer[i + 1]!);
    maxY = Math.max(maxY, outer[i + 1]!);
  }
  const size = Math.max(Math.min(maxX - minX, maxY - minY), 0.5);
  const cells = new MinHeap<{ x: number; y: number; half: number; distance: number }>();
  let best = { x: outer[0]!, y: outer[1]!, distance: 0 };
  const add = (x: number, y: number, half: number) => {
    const distance = clearance(path, x, y);
    if (distance > best.distance) best = { x, y, distance };
    cells.push(-(distance + half * Math.SQRT2), { x, y, half, distance });
  };
  for (let x = minX; x < maxX; x += size) for (let y = minY; y < maxY; y += size) add(x + size / 2, y + size / 2, size / 2);
  for (let next = cells.pop(); next; next = cells.pop()) {
    if (-next.key - best.distance <= 0.25) break;
    const { x, y, half } = next.value;
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) add(x + (dx * half) / 2, y + (dy * half) / 2, half / 2);
  }
  return best;
}

export function labelPoint(path: Path, canvas: Canvas): Label {
  const { x, y, distance } = pole(path);
  if (distance >= LABEL_CLEARANCE_MM) return { x, y };
  // Too narrow: put the number just outside, with a line pointing in.
  const margin = LABEL_CLEARANCE_MM;
  for (let away = margin * 2; away <= 40; away += 1) {
    for (let step = 0; step < 16; step++) {
      const angle = (step * Math.PI) / 8 - Math.PI / 2;
      const px = x + away * Math.cos(angle), py = y + away * Math.sin(angle);
      if (px < margin || py < margin || px > canvas.widthMm - margin || py > canvas.heightMm - margin) continue;
      if (clearance(path, px, py) <= -margin) return { x: px, y: py, leader: [x, y] };
    }
  }
  return { x, y };
}
