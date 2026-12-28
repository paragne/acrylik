import type { Adjust, Canvas, Crop, Pixels, Rgb } from './types';

export type Rotation = 0 | 90 | 180 | 270;

/** Largest crop with the canvas shape, in fractions of the rotated photo. */
export function fillCrop(
  srcWidth: number,
  srcHeight: number,
  rotation: number,
  canvas: Canvas,
  offset: [number, number],
): Crop {
  const quarter = rotation % 180 !== 0;
  const width = quarter ? srcHeight : srcWidth;
  const height = quarter ? srcWidth : srcHeight;
  const target = canvas.widthMm / canvas.heightMm;
  const w = Math.min(1, (height * target) / width);
  const h = Math.min(1, width / target / height);
  return [(1 - w) * offset[0], (1 - h) * offset[1], w, h];
}

/** Which source pixels each output pixel covers along one axis, with their weights. */
function spans(start: number, length: number, count: number, limit: number): [number, number][][] {
  const step = length / count;
  return Array.from({ length: count }, (_, i) => {
    const from = start + i * step;
    const to = from + step;
    const list: [number, number][] = [];
    for (let p = Math.floor(from); p < to - 1e-9; p++) {
      const weight = Math.min(to, p + 1) - Math.max(from, p);
      list.push([Math.min(limit - 1, Math.max(0, p)), weight / step]);
    }
    return list;
  });
}

function adjusted(rgb: [number, number, number], { brightness, contrast, saturation }: Adjust): number[] {
  const toned = rgb.map(v => {
    const lit = Math.min(255, Math.max(0, v + brightness * 1.28));
    return Math.min(255, Math.max(0, (lit - 128) * (1 + contrast / 100) + 128));
  });
  const gray = 0.2126 * toned[0]! + 0.7152 * toned[1]! + 0.0722 * toned[2]!;
  return toned.map(v => gray + (v - gray) * (1 + saturation / 100));
}

/** Rotates, crops, resizes and adjusts an already upright photo. */
export function prepare(src: Pixels, crop: Crop, rotation: Rotation, longEdge: number, adjust: Adjust): Rgb {
  const quarter = rotation % 180 !== 0;
  const rotatedWidth = quarter ? src.height : src.width;
  const rotatedHeight = quarter ? src.width : src.height;
  const [cx, cy, cw, ch] = [
    crop[0] * rotatedWidth,
    crop[1] * rotatedHeight,
    crop[2] * rotatedWidth,
    crop[3] * rotatedHeight,
  ];
  const width = cw >= ch ? longEdge : Math.max(1, Math.round((longEdge * cw) / ch));
  const height = ch >= cw ? longEdge : Math.max(1, Math.round((longEdge * ch) / cw));
  const columns = spans(cx, cw, width, rotatedWidth);
  const rows = spans(cy, ch, height, rotatedHeight);

  const index = (x: number, y: number) => {
    if (rotation === 90) return (src.height - 1 - x) * src.width + y;
    if (rotation === 180) return (src.height - 1 - y) * src.width + (src.width - 1 - x);
    if (rotation === 270) return x * src.width + (src.width - 1 - y);
    return y * src.width + x;
  };

  const rgb = new Uint8ClampedArray(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0;
      for (const [sy, wy] of rows[y]!) {
        for (const [sx, wx] of columns[x]!) {
          const i = index(sx, sy) * 4;
          const alpha = src.data[i + 3]! / 255;
          const w = wx * wy;
          r += w * (src.data[i]! * alpha + 255 * (1 - alpha));
          g += w * (src.data[i + 1]! * alpha + 255 * (1 - alpha));
          b += w * (src.data[i + 2]! * alpha + 255 * (1 - alpha));
        }
      }
      rgb.set(adjusted([r, g, b], adjust), (y * width + x) * 3);
    }
  }
  return { width, height, rgb };
}
