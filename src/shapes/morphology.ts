function disk(radius: number): [number, number][] {
  const offsets: [number, number][] = [];
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++)
      if (dx * dx + dy * dy <= radius * radius + radius) offsets.push([dx, dy]);
  return offsets;
}

/** Areas where a brush of this radius does not fit are given to a neighbor in the same group. */
export function enforceWidth(
  labels: Int32Array,
  width: number,
  height: number,
  radius: number,
  group?: Int32Array,
): Int32Array {
  const offsets = disk(radius);
  const stamp = (p: number, visit: (q: number) => void) => {
    const x = p % width, y = (p - x) / width;
    for (const [dx, dy] of offsets) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < width && yy < height) visit(yy * width + xx);
    }
  };
  const differs = (p: number, map: Int32Array | Uint8Array) =>
    (p % width > 0 && map[p - 1] !== map[p]) ||
    (p % width < width - 1 && map[p + 1] !== map[p]) ||
    (p >= width && map[p - width] !== map[p]) ||
    (p < (height - 1) * width && map[p + width] !== map[p]);

  const core = new Uint8Array(labels.length).fill(1);
  for (let p = 0; p < labels.length; p++) {
    if (differs(p, labels)) stamp(p, q => { if (labels[q] !== labels[p]) core[q] = 0; });
  }
  const opened = core.slice();
  for (let p = 0; p < labels.length; p++) {
    if (core[p] && differs(p, core)) stamp(p, q => { opened[q] = 1; });
  }

  // Grow the opened areas back into what was too thin, one ring at a time.
  const out = labels.slice();
  const done = opened;
  let edge: number[] = [];
  for (let p = 0; p < labels.length; p++) if (done[p]) edge.push(p);
  while (edge.length) {
    const next: number[] = [];
    for (const p of edge) {
      const x = p % width, y = (p - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
          const q = yy * width + xx;
          if (done[q] || (group && group[q] !== group[p])) continue;
          done[q] = 1;
          out[q] = out[p]!;
          next.push(q);
        }
      }
    }
    edge = next;
  }
  return out;
}

/** Blurs each label's mask and keeps the strongest at each pixel, which removes ragged fingers and notches. */
export function regularize(
  labels: Int32Array,
  width: number,
  height: number,
  sigma: number,
  group?: Int32Array,
): Int32Array {
  const radius = Math.max(1, Math.ceil(sigma * 2.5));
  const kernel = Array.from({ length: 2 * radius + 1 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)));
  const total = kernel.reduce((s, v) => s + v, 0);
  kernel.forEach((v, i) => (kernel[i] = v / total));

  const boxes = new Map<number, [number, number, number, number, number]>();
  for (let p = 0; p < labels.length; p++) {
    const x = p % width, y = (p - x) / width;
    const box = boxes.get(labels[p]!);
    if (!box) boxes.set(labels[p]!, [x, y, x, y, group ? group[p]! : 0]);
    else {
      box[0] = Math.min(box[0], x);
      box[2] = Math.max(box[2], x);
      box[3] = y;
    }
  }

  const best = new Float32Array(labels.length).fill(-1);
  const out = labels.slice();
  // Clamped coordinates, looked up instead of computed in the inner loops.
  const span = (limit: number) => Int32Array.from({ length: limit + 2 * radius }, (_, i) => Math.min(limit - 1, Math.max(0, i - radius)));
  const columnAt = span(width);
  const rowAt = span(height);
  const weights = Float64Array.from(kernel);
  for (const [label, [minX, minY, maxX, maxY, own]] of boxes) {
    const x0 = Math.max(0, minX - radius), x1 = Math.min(width - 1, maxX + radius);
    const y0 = Math.max(0, minY - radius), y1 = Math.min(height - 1, maxY + radius);
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    const rows = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const line = (y0 + y) * width;
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = 0; k < weights.length; k++) {
          if (labels[line + columnAt[x0 + x + k]!] === label) sum += weights[k]!;
        }
        rows[y * w + x] = sum;
      }
    }
    // Rows of the box, clamped to the image and then to the box.
    const inBox = Int32Array.from({ length: h + 2 * radius }, (_, i) => Math.min(h - 1, Math.max(0, rowAt[y0 + i]! - y0)) * w);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y0 + y) * width + x0 + x;
        if (group && group[p] !== own) continue;
        let sum = 0;
        for (let k = 0; k < weights.length; k++) sum += weights[k]! * rows[inBox[y + k]! + x]!;
        if (sum > best[p]!) {
          best[p] = sum;
          out[p] = label;
        }
      }
    }
  }
  return out;
}
