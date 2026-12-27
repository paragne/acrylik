import { expect, test } from 'vitest';
import { hexToHsl, hslToHex, parseHex } from './color-input';

test.each([
  ['#87b5e0', '#87b5e0'],
  ['87B5E0', '#87b5e0'],
  [' #8be ', '#88bbee'],
  ['', null],
  ['#12', null],
  ['blue', null],
  ['#87b5e0ff', null],
])('parseHex(%j)', (text, hex) => expect(parseHex(text)).toBe(hex));

test.each([
  ['#87b5e0', [209, 59, 70]],
  ['#808080', [0, 0, 50]],
  ['#ff0000', [0, 100, 50]],
  ['#ff0001', [0, 100, 50]],
  ['#ffffff', [0, 0, 100]],
  ['#000000', [0, 0, 0]],
])('hexToHsl(%s)', (hex, hsl) => expect(hexToHsl(hex)).toEqual(hsl));

test.each([
  [[0, 100, 50], '#ff0000'],
  [[360, 100, 50], '#ff0000'],
  [[120, 100, 25], '#008000'],
  [[240, 100, 50], '#0000ff'],
  [[0, 0, 100], '#ffffff'],
] as const)('hslToHex(%j)', (hsl, hex) => expect(hslToHex([...hsl])).toBe(hex));
