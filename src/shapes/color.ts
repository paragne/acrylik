const LINEAR = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

export function oklabImage(rgb: Uint8ClampedArray, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height * 3);
  for (let i = 0; i < out.length; i += 3) {
    const r = LINEAR[rgb[i]!]!, g = LINEAR[rgb[i + 1]!]!, b = LINEAR[rgb[i + 2]!]!;
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    out[i] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    out[i + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    out[i + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  }
  return out;
}

const BLACK = 0.355;
const WHITE = 0.985;
const KNEE = 0.55;

/** Keeps mid and light tones; compresses only the darks that paint cannot reach. */
export function toPaintRange(lab: Float32Array): Float32Array {
  const out = lab.slice();
  for (let i = 0; i < out.length; i += 3) {
    const l = out[i]!;
    out[i] = Math.min(WHITE, l < KNEE ? BLACK + (KNEE - BLACK) * (Math.max(0, l) / KNEE) ** 1.8 : l);
  }
  return out;
}
