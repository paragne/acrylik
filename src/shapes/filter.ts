const RADIUS = 4;
const SPATIAL_SIGMA = 3;
const RANGE_SIGMA = 16;

/** Smooths flat areas and leaves strong edges. */
export function bilateral(rgb: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const spatial: [number, number, number][] = [];
  for (let dy = -RADIUS; dy <= RADIUS; dy++)
    for (let dx = -RADIUS; dx <= RADIUS; dx++)
      spatial.push([dx, dy, Math.exp(-(dx * dx + dy * dy) / (2 * SPATIAL_SIGMA ** 2))]);
  // Weight by the squared color difference summed over the three channels.
  const range = new Float32Array(3 * 255 * 255 + 1);
  for (let d = 0; d < range.length; d++) range[d] = Math.exp(-d / (6 * RANGE_SIGMA ** 2));

  const out = new Uint8ClampedArray(rgb.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      const r0 = rgb[i]!, g0 = rgb[i + 1]!, b0 = rgb[i + 2]!;
      let r = 0, g = 0, b = 0, total = 0;
      for (const [dx, dy, s] of spatial) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
        const j = (yy * width + xx) * 3;
        const r1 = rgb[j]!, g1 = rgb[j + 1]!, b1 = rgb[j + 2]!;
        const w = s * range[(r1 - r0) ** 2 + (g1 - g0) ** 2 + (b1 - b0) ** 2]!;
        r += w * r1;
        g += w * g1;
        b += w * b1;
        total += w;
      }
      out[i] = r / total;
      out[i + 1] = g / total;
      out[i + 2] = b / total;
    }
  }
  return out;
}
