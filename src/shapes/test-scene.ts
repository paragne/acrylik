import type { Model } from './model';
import type { Rgb } from './types';

/** Sky, ground and a box lit from the left. */
export function scene(width = 275, height = 350): Rgb {
  const rgb = new Uint8ClampedArray(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width, v = y / height;
      let color = v < 0.6 ? [110 + 80 * v, 160 + 70 * v, 225] : [90, 130, 60];
      if (u > 0.3 && u < 0.7 && v > 0.55 && v < 0.85) color = u < 0.5 ? [200, 80, 60] : [120, 45, 35];
      rgb.set(color, (y * width + x) * 3);
    }
  }
  return { width, height, rgb };
}

export function flat(width: number, height: number, color = [90, 120, 160]): Rgb {
  const rgb = new Uint8ClampedArray(width * height * 3);
  for (let i = 0; i < rgb.length; i += 3) rgb.set(color, i);
  return { width, height, rgb };
}

/** A model painted by hand at 2 pixels per millimetre. Tone 0 is the base. */
export function paintModel(
  width: number,
  height: number,
  at: (x: number, y: number) => [object: number, tone?: number],
): Model {
  const object = new Int32Array(width * height);
  const tone = new Int32Array(width * height);
  const lab = new Float32Array(width * height * 3);
  const objects: Model['objects'] = new Map();
  const kinds: Model['kinds'] = new Map();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const [o, t = 0] = at(x, y);
      object[p] = o;
      tone[p] = t;
      if (!objects.has(o)) objects.set(o, { depth: 'middle', order: objects.size, base: 100 + o });
      if (t) kinds.set(t, 'shadow');
      lab.set([0.4 + 0.2 * (o % 3) - (t ? 0.15 : 0), 0, 0], p * 3);
    }
  }
  const canvas = { widthMm: width / 2, heightMm: height / 2 };
  return { width, height, canvas, lab, fine: object.slice(), object, tone, kinds, objects, nextId: 200 };
}
