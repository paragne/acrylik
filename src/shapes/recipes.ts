import { paintMillilitres, solve, type TableRow } from '../mixing/mixer';
import type { Id, Lab, Mix } from './types';

const SAME_MIX = 0.025;
const OUT_OF_RANGE = 0.06;

const distance = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

interface Group {
  /** Area-weighted mean of the members' targets. */
  lab: Lab;
  area: number;
  /** The mix of the largest member, to find near-identical ones. */
  near: Lab;
}

function join(a: Group, b: Group): void {
  const area = a.area + b.area;
  a.lab = a.lab.map((v, c) => (v * a.area + b.lab[c]! * b.area) / area) as Lab;
  a.area = area;
}

/**
 * A recipe for each target. Near-identical ones are mixed as one batch, and the closest batches
 * are shared until there are no more than `maxMixes`.
 */
export function assignMixes(
  targets: readonly { lab: Lab; areaMm2: number }[],
  table: readonly TableRow[],
  maxMixes: number,
): { mixes: Mix[]; mixOf: Id[] } {
  const own = targets.map(t => solve(t.lab, table));
  const largestFirst = targets.map((_, i) => i).sort((a, b) => targets[b]!.areaMm2 - targets[a]!.areaMm2);

  const groups: Group[] = [];
  for (const i of largestFirst) {
    const next: Group = { lab: targets[i]!.lab, area: targets[i]!.areaMm2, near: own[i]!.predicted };
    const same = groups.find(g => distance(g.near, next.near) < SAME_MIX);
    if (same) join(same, next);
    else groups.push(next);
  }
  // Ward's rule: share the two batches whose joint color costs the least painted area.
  while (groups.length > Math.max(1, maxMixes)) {
    let best: [number, number] = [0, 1];
    let cost = Infinity;
    groups.forEach((a, i) => {
      for (let j = i + 1; j < groups.length; j++) {
        const b = groups[j]!;
        const c = ((a.area * b.area) / (a.area + b.area)) * distance(a.lab, b.lab) ** 2;
        if (c < cost) {
          cost = c;
          best = [i, j];
        }
      }
    });
    join(groups[best[0]]!, groups[best[1]]!);
    groups.splice(best[1], 1);
  }

  const batches = groups.map(g => ({ solution: solve(g.lab, table), area: 0, worst: 0, unreachable: false }));
  const batchOf = targets.map((t, i) => {
    let nearest = 0;
    batches.forEach((b, j) => {
      if (distance(t.lab, b.solution.predicted) < distance(t.lab, batches[nearest]!.solution.predicted)) nearest = j;
    });
    const batch = batches[nearest]!;
    batch.area += t.areaMm2;
    batch.worst = Math.max(batch.worst, distance(t.lab, batch.solution.predicted));
    batch.unreachable ||= own[i]!.distance > OUT_OF_RANGE;
    return nearest;
  });

  const order = batches
    .map((_, j) => j)
    .filter(j => batches[j]!.area > 0)
    .sort((a, b) => batches[b]!.area - batches[a]!.area || a - b);
  const idOf: Id[] = [];
  const mixes = order.map((j, n): Mix => {
    const { solution, area, worst, unreachable } = batches[j]!;
    idOf[j] = n + 1;
    return {
      id: n + 1,
      parts: solution.parts,
      predicted: solution.predicted,
      distance: worst,
      outOfRange: unreachable,
      millilitres: paintMillilitres(area / 100),
    };
  });
  return { mixes, mixOf: batchOf.map(j => idOf[j]!) };
}
