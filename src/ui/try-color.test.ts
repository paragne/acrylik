// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import type { Part } from '../mixing/mixer';
import { hexToHsl, hslToHex } from './color-input';
import type { RecipeResult } from './recipe-client';
import { createTryColor } from './try-color';

const WAITING = 'Working out the recipe';
const NOTE = 'Mix, test on scrap, let dry, adjust. Acrylics usually dry darker.';
const OUT_OF_REACH = "These paints can't reach this color. This is the nearest mix.";
const HEX_ERROR = 'Enter a color like #87b5e0';

function setup() {
  const requested: string[] = [];
  const view = createTryColor(hex => requested.push(hex));
  const input = (label: string) => {
    const match = [...view.element.querySelectorAll('label')].find(l => l.textContent!.trim() === label);
    return view.element.querySelector<HTMLInputElement>(`#${match!.htmlFor}`)!;
  };
  const slide = (label: string, value: number) => {
    input(label).value = String(value);
    input(label).dispatchEvent(new Event('input', { bubbles: true }));
  };
  const typeHex = (value: string) => {
    input('Hex color').value = value;
    input('Hex color').dispatchEvent(new Event('change', { bubbles: true }));
  };
  const sliders = () => ['Hue', 'Saturation', 'Lightness'].map(l => Number(input(l).value));
  const status = () => view.element.querySelector('[role="status"]')!.textContent!;
  const text = () => view.element.textContent!;
  return { view, requested, input, slide, typeHex, sliders, status, text };
}

function result(parts: Part[], overrides: Partial<RecipeResult['solution']> = {}): RecipeResult {
  return {
    target: '#87b5e0',
    solution: { parts, predicted: [0, 0, 0], hex: '#80b2ec', distance: 0.02, outOfRange: false, ...overrides },
  };
}
const sky = result([{ paint: 1, parts: 4 }, { paint: 10, parts: 1 }]);
const withStrongPaint = result([{ paint: 1, parts: 4 }, { paint: 11, parts: 1 }]);

test('starts on the default color and says it is working', () => {
  const { sliders, input, status } = setup();
  expect(sliders()).toEqual([209, 59, 70]);
  expect(input('Hex color').value).toBe('#87b5e0');
  expect(status()).toContain(WAITING);
});

test('a slider requests its color and updates the hex field', () => {
  const { slide, requested, input } = setup();
  slide('Hue', 120);
  expect(requested).toEqual([hslToHex([120, 59, 70])]);
  expect(input('Hex color').value).toBe(requested[0]);
});

test('hue survives dragging saturation to 0 and back', () => {
  const { slide, requested } = setup();
  slide('Saturation', 0);
  slide('Saturation', 59);
  expect(requested.at(-1)).toBe(hslToHex([209, 59, 70]));
});

test('a typed hex is requested exactly and moves the sliders', () => {
  const { typeHex, requested, sliders, input } = setup();
  typeHex('8be');
  expect(requested).toEqual(['#88bbee']);
  expect(sliders()).toEqual(hexToHsl('#88bbee'));
  expect(input('Hex color').value).toBe('#88bbee');
});

test('an invalid hex shows a message and keeps the last recipe', () => {
  const { view, typeHex, requested, input, status, text } = setup();
  view.show(sky);
  const before = status();
  typeHex('blue');
  expect(requested).toEqual([]);
  expect(text()).toContain(HEX_ERROR);
  expect(input('Hex color').getAttribute('aria-invalid')).toBe('true');
  expect(status()).toBe(before);
});

test.each(['a valid hex', 'a slider'])('%s clears the hex message', way => {
  const { typeHex, slide, input, text } = setup();
  typeHex('blue');
  if (way === 'a slider') slide('Hue', 10);
  else typeHex('#123456');
  expect(text()).not.toContain(HEX_ERROR);
  expect(input('Hex color').getAttribute('aria-invalid')).not.toBe('true');
});

test('shows target beside mix, the recipe and the advice', () => {
  const { view, text, status } = setup();
  view.show(sky);
  expect(text()).toContain('#87b5e0');
  expect(text()).toContain('#80b2ec');
  expect(status()).toContain('4 Titanium white : 1 Ultramarine blue');
  expect(status()).toContain(NOTE);
  expect(status()).not.toContain(OUT_OF_REACH);
  expect(status()).not.toContain(WAITING);
});

test('says when the paints cannot reach the color', () => {
  const { view, status } = setup();
  view.show(result(sky.solution.parts, { outOfRange: true }));
  expect(status()).toContain(OUT_OF_REACH);
});

test('the strong paint note comes and goes with the recipe', () => {
  const { view, status } = setup();
  view.show(withStrongPaint);
  expect(status()).toContain('Phthalo blue is strong. Add it a little at a time.');
  view.show(sky);
  expect(status()).not.toContain('strong');
});

test('says when recipes cannot be worked out', () => {
  const { view, status } = setup();
  view.fail();
  expect(status()).toBe('Recipes could not be worked out. Reload the page to try again.');
});
