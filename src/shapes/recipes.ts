import { paintMillilitres, solve, type Solution, type TableRow } from '../mixing/mixer';
import type { Id, Lab, Mix } from './types';

const SAME_MIX = 0.025;

const distance = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** A recipe for each target, with near-identical ones mixed as one batch. */
export function assignMixes(
  targets: readonly { lab: Lab; areaMm2: number }[],
  table: readonly TableRow[],
  maxMixes: number,
): { mixes: Mix[]; mixOf: Id[] } {
  const solutions = targets.map(t => solve(t.lab, table));
  const largestFirst = targets.map((_, i) => i).sort((a, b) => targets[b]!.areaMm2 - targets[a]!.areaMm2);
  let chosen: Solution[] = [];
  const group: number[] = [];
  for (let threshold = SAME_MIX; ; threshold *= 1.15) {
    chosen = [];
    for (const i of largestFirst) {
      const own = solutions[i]!;
      let near = -1, best = Infinity;
      chosen.forEach((s, j) => {
        const d = distance(s.predicted, own.predicted);
        if (d < best) {
          near = j;
          best = d;
        }
      });
      if (near < 0 || best >= threshold) near = chosen.push(own) - 1;
      group[i] = near;
    }
    if (chosen.length <= maxMixes) break;
  }

  const totals = chosen.map(() => ({ area: 0, worst: 0 }));
  targets.forEach((t, i) => {
    const total = totals[group[i]!]!;
    total.area += t.areaMm2;
    total.worst = Math.max(total.worst, distance(t.lab, chosen[group[i]!]!.predicted));
  });
  const order = chosen.map((_, j) => j).sort((a, b) => totals[b]!.area - totals[a]!.area || a - b);
  const idOf: Id[] = [];
  const mixes = order.map((j, n): Mix => {
    idOf[j] = n + 1;
    return {
      id: n + 1,
      parts: chosen[j]!.parts,
      predicted: chosen[j]!.predicted,
      distance: totals[j]!.worst,
      outOfRange: totals[j]!.worst > 0.06,
      millilitres: paintMillilitres(totals[j]!.area / 100),
    };
  });
  return { mixes, mixOf: group.map(j => idOf[j]!) };
}
