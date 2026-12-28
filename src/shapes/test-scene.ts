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
