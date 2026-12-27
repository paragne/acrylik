// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { paints } from '../mixing/paints';
import { createPaintList } from './paint-list';

const list = createPaintList(paints);
const items = [...list.querySelectorAll('li')];

/** The color as this DOM writes it back, so formats compare equal. Hex case is irrelevant in CSS. */
function normalized(color: string): string {
  const probe = document.createElement('div');
  probe.style.backgroundColor = color;
  return probe.style.backgroundColor.toLowerCase();
}

test('lists the 16 paints with number and name', () => {
  expect(items).toHaveLength(16);
  expect(items[0]!.textContent).toMatch(/^1\D*Titanium white/);
  expect(items[15]!.textContent).toMatch(/^16\D*Burnt umber/);
});

test('shows a tube color for each paint and a tint for all but white', () => {
  expect(list.querySelectorAll('[data-swatch="tube"]')).toHaveLength(16);
  expect(list.querySelectorAll('[data-swatch="tint"]')).toHaveLength(15);
  expect(items[0]!.querySelector('[data-swatch="tint"]')).toBeNull();
});

test('phthalo blue shows its tube color and its 10:1 tint', () => {
  const color = (kind: string) =>
    items[10]!.querySelector<HTMLElement>(`[data-swatch="${kind}"]`)!.style.backgroundColor.toLowerCase();
  expect(color('tube')).toBe(normalized('#373a57'));
  expect(color('tint')).toBe(normalized('#5db9e0'));
});

test('marks the four strong paints in words', () => {
  const strong = items.flatMap((li, i) =>
    li.textContent!.includes('Strong: add a little at a time') ? [i + 1] : [],
  );
  expect(strong).toEqual([2, 9, 11, 13]);
});
