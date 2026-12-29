import spectral, { type Color } from 'spectral.js';
import { paintById, paints } from './paints';

/** OKLab. */
export type Lab = [number, number, number];

export interface Part {
  /** Paint id, 1 to 16. */
  paint: number;
  parts: number;
}

export interface TableRow {
  recipe: Part[];
  lab: Lab;
}

const swatchColors = new Map(paints.map(p => [p.id, new spectral.Color(p.swatch)]));
const mixColors = new Map(
  paints.map(p => {
    const color = new spectral.Color(p.mix);
    color.tintingStrength = p.tinting;
    return [p.id, color];
  }),
);

function colorOf(colors: Map<number, Color>, id: number): Color {
  return colors.get(paintById(id).id)!;
}

export function mix(recipe: readonly Part[]): Color {
  const [first] = recipe;
  if (!first) throw new RangeError('A recipe needs at least one paint');
  if (recipe.length === 1) return colorOf(swatchColors, first.paint);
  // spectral.js squares the factor, so the square root keeps the mix linear in parts.
  return spectral.mix(
    ...recipe.map(({ paint, parts }): [Color, number] => [colorOf(mixColors, paint), Math.sqrt(parts)]),
  );
}

const PAIR_RATIOS: readonly [number, number][] = [
  [1, 1], [2, 1], [3, 1], [4, 1], [6, 1], [8, 1], [12, 1], [20, 1],
  [1, 2], [1, 3], [1, 4], [1, 6], [1, 8], [1, 12], [1, 20], [3, 2], [2, 3],
];

/** Every ratio of these steps where the smallest amount is 1 part. */
const TRIPLE_STEPS = [1, 2, 4, 8, 16];
const TRIPLE_RATIOS = TRIPLE_STEPS.flatMap(a =>
  TRIPLE_STEPS.flatMap(b =>
    TRIPLE_STEPS.filter(c => Math.min(a, b, c) === 1).map((c): [number, number, number] => [a, b, c]),
  ),
);

/** All recipes of 1 to 3 tubes. The order decides ties when solving. */
export function buildTable(): TableRow[] {
  const table: TableRow[] = [];
  const add = (...recipe: Part[]) => table.push({ recipe, lab: mix(recipe).OKLab });
  paints.forEach(({ id: first }, i) => {
    add({ paint: first, parts: 1 });
    paints.slice(i + 1).forEach(({ id: second }, j) => {
      for (const [a, b] of PAIR_RATIOS) add({ paint: first, parts: a }, { paint: second, parts: b });
      for (const { id: third } of paints.slice(i + j + 2)) {
        for (const [a, b, c] of TRIPLE_RATIOS) {
          add({ paint: first, parts: a }, { paint: second, parts: b }, { paint: third, parts: c });
        }
      }
    });
  });
  return table;
}

export interface Solution {
  /** Largest amount first. */
  parts: Part[];
  predicted: Lab;
  /** Predicted color, lowercase. */
  hex: string;
  /** OKLab distance from the target. */
  distance: number;
  /** The paints cannot reach the target; this is the nearest mix. */
  outOfRange: boolean;
}

/** Each extra tube must bring the mix at least this much closer. */
const EXTRA_TUBE_PENALTY = 0.008;
const OUT_OF_RANGE = 0.06;

export function toLab(hex: string): Lab {
  return new spectral.Color(hex).OKLab;
}

export function solve(target: Lab, table: readonly TableRow[]): Solution {
  let best: TableRow | undefined;
  let bestScore = Infinity;
  let distance = Infinity;
  for (const row of table) {
    // Not Math.hypot, which is several times slower over 36,000 rows.
    const dl = row.lab[0] - target[0], da = row.lab[1] - target[1], db = row.lab[2] - target[2];
    const d = Math.sqrt(dl * dl + da * da + db * db);
    const score = d + EXTRA_TUBE_PENALTY * (row.recipe.length - 1);
    if (score < bestScore) {
      best = row;
      bestScore = score;
      distance = d;
    }
  }
  if (!best) throw new RangeError('The recipe table is empty');
  return {
    parts: [...best.recipe].sort((a, b) => b.parts - a.parts),
    predicted: best.lab,
    hex: mix(best.recipe).toString().toLowerCase(),
    distance,
    outOfRange: distance > OUT_OF_RANGE,
  };
}

const WET_LAYER_CM = 0.015;
const WASTE = 1.3;
const MIN_ML = 1;

/** Rough amount of paint for an area, one coat. */
export function paintMillilitres(areaCm2: number): number {
  return Math.max(MIN_ML, areaCm2 * WET_LAYER_CM * WASTE);
}
