import { expect, test } from 'vitest';
import { buildTable, paintMillilitres, solve, toLab, type Solution } from './mixer';
import { paintById } from './paints';

const table = buildTable();
const text = (s: Solution) => s.parts.map(p => `${p.parts} ${paintById(p.paint).name}`).join(' : ');

test.each([
  ['#87b5e0', '4 Titanium white : 1 Ultramarine blue', '#80b2ec', 0.022, false],
  ['#e0ac8a', '16 Titanium white : 8 Yellow ochre : 1 Cadmium red hue', '#e5a78b', 0.015, false],
  ['#7a4a35', '8 Burnt sienna : 1 Cadmium orange hue', '#7a4b38', 0.004, false],
  ['#5a8a3a', '16 Lemon (light) yellow : 8 Cerulean blue hue : 1 Cadmium red hue', '#5b8b38', 0.004, false],
  ['#24401f', '12 Phthalo green : 1 Cadmium red hue', '#144637', 0.036, false],
  ['#808080', '3 Titanium white : 1 Mars black', '#7f7d7d', 0.009, false],
  ['#00d0ff', '3 Titanium white : 2 Cerulean blue hue', '#5dc7de', 0.051, false],
  ['#ffffff', '1 Titanium white', '#fafaf8', 0.016, false],
  ['#e85a9a', '2 Titanium white : 1 Cadmium red hue', '#d96c65', 0.096, true],
  ['#ff0000', '4 Cadmium orange hue : 1 Cadmium red hue', '#dc5c29', 0.094, true],
  ['#000000', '20 Dioxazine purple : 1 Phthalo green', '#131339', 0.225, true],
])('%s gives the same recipe as the prototype', (target, recipe, hex, distance, outOfRange) => {
  const s = solve(toLab(target), table);
  expect(text(s)).toBe(recipe);
  expect(s.hex).toBe(hex);
  expect(s.distance).toBeCloseTo(distance, 3);
  expect(s.outOfRange).toBe(outOfRange);
});

test('solving leaves the table unchanged', () => {
  const before = JSON.stringify(table);
  solve(toLab('#24401f'), table);
  expect(JSON.stringify(table)).toBe(before);
});

test.each([[1000, 19.5], [100, 1.95], [10, 1], [0, 1]])('%d cm2 needs %d ml', (area, ml) =>
  expect(paintMillilitres(area)).toBeCloseTo(ml));
