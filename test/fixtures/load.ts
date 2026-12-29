/// <reference types="node" />
import { decode } from 'fast-png';
import { readFileSync } from 'node:fs';
import type { Pixels } from '../../src/shapes/types';

export const PHOTOS = ['landscape', 'coffee', 'chelsea', 'astronaut'] as const;

export function loadPhoto(name: (typeof PHOTOS)[number]): Pixels {
  if (name === 'landscape') return landscape();
  const png = decode(readFileSync(new URL(`./${name}.png`, import.meta.url)));
  const data = new Uint8ClampedArray(png.width * png.height * 4).fill(255);
  for (let i = 0; i < png.width * png.height; i++) {
    for (let c = 0; c < Math.min(png.channels, 4); c++) data[i * 4 + c] = png.data[i * png.channels + c]!;
  }
  return { width: png.width, height: png.height, data };
}

/** The synthetic scene of the prototype: sky, three hills, a sun and a house, with noise. */
function landscape(): Pixels {
  const width = 720, height = 560;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const set = (x: number, y: number, c: number[]) => data.set(c, (y * width + x) * 4);
  const each = (paint: (x: number, y: number) => number[] | undefined) => {
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const c = paint(x, y);
        if (c) set(x, y, c);
      }
  };
  each((_, y) => {
    const t = y / (height - 1);
    return [90 + 145 * t, 150 + 65 * t, 215 - 25 * t];
  });
  for (const [base, a, color] of [
    [300, 60, [120, 135, 165]],
    [380, 35, [80, 115, 80]],
    [450, 20, [110, 150, 60]],
  ] as const) {
    each((x, y) => {
      const top = Math.floor(base + a * Math.sin(x / 70 + a) + a * 0.4 * Math.sin(x / 23));
      if (y < top) return undefined;
      const shade = 1 - (0.25 * (y - top)) / Math.max(1, height - top - 1);
      return color.map(v => v * shade);
    });
  }
  each((x, y) => (Math.hypot(x - 560, y - 110) <= 34 ? [255, 240, 190] : undefined));
  each((x, y) => (y >= 400 && y <= 480 && x >= 180 && x <= 290 ? (x >= 235 ? [110, 42, 34] : [170, 70, 50]) : undefined));
  each((x, y) => {
    const rise = (y - 345) / (402 - 345);
    return rise >= 0 && rise <= 1 && x >= 235 - 70 * rise && x <= 235 + 70 * rise ? [75, 60, 65] : undefined;
  });
  // Park-Miller noise, so every run sees the same picture.
  let seed = 3;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < width * height; i++) {
    const noise = 5 * Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
    for (let c = 0; c < 3; c++) data[i * 4 + c] = data[i * 4 + c]! + noise;
  }
  return { width, height, data };
}
