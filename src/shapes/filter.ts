const RADIUS = 4;
const SPATIAL_SIGMA = 3;
const RANGE_SIGMA = 16;

/** Smooths flat areas and leaves strong edges. */
export function bilateral(rgb: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  // Flat typed arrays: this is the busiest loop in the app.
  const count = (2 * RADIUS + 1) ** 2;
  const across = new Int32Array(count);
  const down = new Int32Array(count);
  const offset = new Int32Array(count);
  const spatial = new Float64Array(count);
  let n = 0;
  for (let dy = -RADIUS; dy <= RADIUS; dy++) {
    for (let dx = -RADIUS; dx <= RADIUS; dx++, n++) {
      across[n] = dx;
      down[n] = dy;
      offset[n] = (dy * width + dx) * 3;
      spatial[n] = Math.exp(-(dx * dx + dy * dy) / (2 * SPATIAL_SIGMA ** 2));
    }
  }
  // Weight by the squared color difference summed over the three channels.
  const range = new Float64Array(3 * 255 * 255 + 1);
  for (let d = 0; d < range.length; d++) range[d] = Math.exp(-d / (6 * RANGE_SIGMA ** 2));

  const out = new Uint8ClampedArray(rgb.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      const inside = x >= RADIUS && y >= RADIUS && x < width - RADIUS && y < height - RADIUS;
      const r0 = rgb[i]!, g0 = rgb[i + 1]!, b0 = rgb[i + 2]!;
      let r = 0, g = 0, b = 0, total = 0;
      for (let k = 0; k < count; k++) {
        if (!inside) {
          const xx = x + across[k]!, yy = y + down[k]!;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
        }
        const j = i + offset[k]!;
        const r1 = rgb[j]!, g1 = rgb[j + 1]!, b1 = rgb[j + 2]!;
        const dr = r1 - r0, dg = g1 - g0, db = b1 - b0;
        const w = spatial[k]! * range[dr * dr + dg * dg + db * db]!;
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
