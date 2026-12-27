import { expect, test } from 'vitest';
import { formatRecipe, strongNote } from './recipe-text';

const p = (paint: number, parts: number) => ({ paint, parts });

test('a mix lists parts and paint names', () =>
  expect(formatRecipe([p(1, 4), p(10, 1)])).toBe('4 Titanium white : 1 Ultramarine blue'));

test('a single tube needs no mixing', () =>
  expect(formatRecipe([p(1, 1)])).toBe('Titanium white, straight from the tube'));

test('no strong note without a strong paint', () =>
  expect(strongNote([p(1, 4), p(10, 1)])).toBeNull());

test('no strong note for a single tube', () => expect(strongNote([p(11, 1)])).toBeNull());

test('one strong paint', () =>
  expect(strongNote([p(1, 4), p(11, 1)])).toBe('Phthalo blue is strong. Add it a little at a time.'));

test('two strong paints', () =>
  expect(strongNote([p(1, 4), p(9, 1), p(13, 1)])).toBe(
    'Dioxazine purple and Phthalo green are strong. Add them a little at a time.',
  ));

test('three strong paints', () =>
  expect(strongNote([p(2, 1), p(9, 1), p(11, 1)])).toBe(
    'Mars black, Dioxazine purple and Phthalo blue are strong. Add them a little at a time.',
  ));

test('a strong paint that is most of the mix is not called out', () => {
  expect(strongNote([p(13, 12), p(7, 1)])).toBeNull();
  expect(strongNote([p(9, 20), p(13, 1)])).toBe('Phthalo green is strong. Add it a little at a time.');
});

test('a strong paint in equal parts is called out', () =>
  expect(strongNote([p(11, 1), p(1, 1)])).toBe('Phthalo blue is strong. Add it a little at a time.'));
