import { contains, pathArea } from './geometry';
import type { Path, Project } from './types';

/** Samples per millimetre. */
const DENSITY = 2;
/** Samples this close to an edge may fall on either side of it. */
const EDGE_MM = 0.5;

/** Even-odd scanline fill, independent of the code that made the rings. */
function fill(path: Path, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let row = 0; row < height; row++) {
    const y = (row + 0.5) / DENSITY;
    const crossings: number[] = [];
    for (const ring of path.rings) {
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const yi = ring[i + 1]!, yj = ring[j + 1]!;
        if (yi > y !== yj > y) crossings.push(ring[i]! + ((y - yi) / (yj - yi)) * (ring[j]! - ring[i]!));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const from = Math.max(0, Math.ceil(crossings[k]! * DENSITY - 0.5));
      const to = Math.min(width, Math.ceil(crossings[k + 1]! * DENSITY - 0.5));
      out.fill(1, row * width + from, row * width + Math.max(from, to));
    }
  }
  return out;
}

function nearEdge(paths: readonly Path[], x: number, y: number): boolean {
  return paths.some(path =>
    [[0, 0], [EDGE_MM, 0], [-EDGE_MM, 0], [0, EDGE_MM], [0, -EDGE_MM]].some(
      ([dx, dy]) => contains(path, x + dx!, y + dy!) !== contains(path, x, y),
    ),
  );
}

/** The rules of requirements section 4. Returns what is broken. */
export function checkInvariants(project: Project): string[] {
  const broken: string[] = [];
  const width = Math.floor(project.canvas.widthMm * DENSITY);
  const height = Math.floor(project.canvas.heightMm * DENSITY);
  const shapes = new Map(project.shapes.map(s => [s.id, s]));
  const at = (p: number): [number, number] => [((p % width) + 0.5) / DENSITY, (Math.floor(p / width) + 0.5) / DENSITY];

  const bases = project.objects.map(o => shapes.get(o.baseShape)!);
  const filled = bases.map(b => fill(b.visible, width, height));
  const cover = new Uint8Array(width * height);
  for (const mask of filled) for (let p = 0; p < mask.length; p++) cover[p]! += mask[p]!;
  let holes = 0;
  for (let p = 0; p < cover.length; p++) {
    if (cover[p] !== 1 && !nearEdge(bases.map(b => b.visible), ...at(p))) holes++;
  }
  if (holes) broken.push(`${holes} points are not covered by exactly one base`);

  project.objects.forEach((object, i) => {
    const base = bases[i]!;
    const later = bases.slice(i + 1).map(b => b.visible);
    const under = new Uint8Array(width * height);
    for (const mask of filled.slice(i + 1)) for (let p = 0; p < mask.length; p++) under[p]! |= mask[p]!;
    for (const id of [object.baseShape, ...object.toneShapes]) {
      const shape = shapes.get(id);
      if (!shape) {
        broken.push(`shape ${id} is missing`);
        continue;
      }
      const visible = fill(shape.visible, width, height);
      const painted = fill(shape.painted, width, height);
      let outside = 0, uncovered = 0, spill = 0;
      for (let p = 0; p < visible.length; p++) {
        if (visible[p] && !filled[i]![p] && !nearEdge([base.visible], ...at(p))) outside++;
        if (visible[p] && !painted[p] && !nearEdge([shape.visible], ...at(p))) uncovered++;
        if (painted[p] && !visible[p] && !under[p] && !nearEdge([shape.visible, ...later], ...at(p))) spill++;
      }
      if (outside) broken.push(`shape ${id} leaves its object at ${outside} points`);
      if (uncovered) broken.push(`shape ${id} paints less than it shows at ${uncovered} points`);
      if (spill) broken.push(`shape ${id} bleeds where nothing covers it at ${spill} points`);
      if (pathArea(shape.visible) < project.settings.minAreaMm2 - 1e-6) broken.push(`shape ${id} is too small`);
      const mix = project.mixes.find(m => m.id === shape.mix);
      if (!mix) broken.push(`shape ${id} has no mix`);
      else if (mix.parts.length < 1 || mix.parts.length > 3) broken.push(`mix ${mix.id} has ${mix.parts.length} tubes`);
    }
  });
  return broken;
}
