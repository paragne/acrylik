import { expect, test } from 'vitest';
import { buildTable, mix, type Part } from './mixer';
import { paints } from './paints';

const WHITE = 1;

function idOf(prefix: string): number {
  const paint = paints.find(p => p.name.toLowerCase().startsWith(prefix));
  if (!paint) throw new Error(`no paint starts with ${prefix}`);
  return paint.id;
}

/** Recipe from [name prefix, parts] pairs. */
const recipe = (...pairs: [string, number][]): Part[] =>
  pairs.map(([name, parts]) => ({ paint: idOf(name), parts }));

/** CIE L*, the scale the published tint numbers use. OKLab lightness differs. */
function cieLightness(r: Part[]): number {
  const y = mix(r).XYZ[1];
  return 116 * (y > 216 / 24389 ? Math.cbrt(y) : ((24389 / 27) * y + 16) / 116) - 16;
}

function hue(r: Part[]): number {
  const [, a, b] = mix(r).OKLab;
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
}

function chroma(r: Part[]): number {
  const [, a, b] = mix(r).OKLab;
  return Math.hypot(a, b);
}

function expectBetween(value: number, low: number, high: number) {
  expect(value).toBeGreaterThan(low);
  expect(value).toBeLessThan(high);
}

const tinted = paints.flatMap(p =>
  p.publishedTint === null ? [] : [{ id: p.id, name: p.name, published: p.publishedTint }],
);

test.each(tinted)('10 white : 1 $name matches published tint within 1 L*', ({ id, published }) => {
  const tint = cieLightness([{ paint: WHITE, parts: 10 }, { paint: id, parts: 1 }]);
  expect(Math.abs(tint - published)).toBeLessThan(1);
});

test('lemon + phthalo blue is green', () =>
  expectBetween(hue(recipe(['lemon', 8], ['phthalo b', 1])), 110, 190));

test('cadmium yellow + ultramarine is green or olive', () =>
  expectBetween(hue(recipe(['cadmium y', 4], ['ultra', 1])), 95, 190));

test('cadmium yellow + cadmium red is orange', () =>
  expectBetween(hue(recipe(['cadmium y', 4], ['cadmium r', 1])), 35, 85));

test('yellow + black is olive green', () =>
  expectBetween(hue(recipe(['lemon', 8], ['mars', 1])), 95, 150));

test('ultramarine + burnt sienna is near neutral', () => {
  const ratios: [number, number][] = [[1, 1], [1, 2], [2, 1], [1, 3], [3, 1]];
  const chromas = ratios.map(([a, b]) => chroma(recipe(['ultra', a], ['burnt s', b])));
  expect(Math.min(...chromas)).toBeLessThan(0.035);
});

test('phthalo blue is at least twice as strong as ultramarine in white', () =>
  expect(cieLightness(recipe(['titanium', 5], ['ultra', 1]))).toBeGreaterThan(
    cieLightness(recipe(['titanium', 10], ['phthalo b', 1])),
  ));

test('every recipe has at most 3 tubes', () =>
  expect(Math.max(...buildTable().map(row => row.recipe.length))).toBe(3));

test('table has every recipe of 1 to 3 tubes', () => expect(buildTable()).toHaveLength(36216));

test('a pure tube shows its swatch color', () =>
  expect(mix([{ paint: 9, parts: 1 }]).toString().toLowerCase()).toBe('#3f393b'));
