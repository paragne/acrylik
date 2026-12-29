const SAMPLE = 7;
const ITERATIONS = 20;

/** K-means color groups, seeded by the farthest point so the result is repeatable. */
export function quantize(lab: Float32Array, k = 24): Int32Array {
  const pixels = lab.length / 3;
  const sample: number[] = [];
  for (let p = 0; p < pixels; p += SAMPLE) sample.push(p * 3);

  const centers: number[][] = [[lab[0]!, lab[1]!, lab[2]!]];
  const nearest = new Float64Array(sample.length).fill(Infinity);
  const distance = (i: number, c: number[]) =>
    (lab[i]! - c[0]!) ** 2 + (lab[i + 1]! - c[1]!) ** 2 + (lab[i + 2]! - c[2]!) ** 2;
  while (centers.length < k) {
    let far = 0;
    sample.forEach((i, s) => {
      nearest[s] = Math.min(nearest[s]!, distance(i, centers[centers.length - 1]!));
      if (nearest[s]! > nearest[far]!) far = s;
    });
    if (!(nearest[far]! > 1e-8)) break;
    const i = sample[far]!;
    centers.push([lab[i]!, lab[i + 1]!, lab[i + 2]!]);
  }

  const flat = new Float64Array(centers.length * 3);
  const load = () => centers.forEach((c, i) => flat.set(c, i * 3));
  load();
  const closest = (i: number) => {
    const l = lab[i]!, a = lab[i + 1]!, b = lab[i + 2]!;
    let best = 0, bestDistance = Infinity;
    for (let c = 0; c < flat.length; c += 3) {
      const dl = l - flat[c]!, da = a - flat[c + 1]!, db = b - flat[c + 2]!;
      const d = dl * dl + da * da + db * db;
      if (d < bestDistance) {
        best = c / 3;
        bestDistance = d;
      }
    }
    return best;
  };

  for (let iteration = 0; iteration < ITERATIONS; iteration++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const i of sample) {
      const sum = sums[closest(i)]!;
      sum[0]! += lab[i]!;
      sum[1]! += lab[i + 1]!;
      sum[2]! += lab[i + 2]!;
      sum[3]!++;
    }
    let moved = 0;
    sums.forEach(([l, a, b, n], c) => {
      if (!n) return;
      const next = [l! / n, a! / n, b! / n];
      moved = Math.max(moved, ...next.map((v, j) => Math.abs(v - centers[c]![j]!)));
      centers[c] = next;
    });
    load();
    if (moved < 1e-4) break;
  }

  const labels = new Int32Array(pixels);
  for (let p = 0; p < pixels; p++) labels[p] = closest(p * 3);
  return labels;
}

/** 4-connected areas of equal label, numbered in scan order. */
export function components(labels: Int32Array, width: number, height: number): { labels: Int32Array; count: number } {
  const out = new Int32Array(labels.length).fill(-1);
  const stack = new Int32Array(labels.length);
  let count = 0;
  for (let start = 0; start < labels.length; start++) {
    if (out[start] !== -1) continue;
    const value = labels[start];
    out[start] = count;
    stack[0] = start;
    let size = 1;
    const visit = (p: number) => {
      if (out[p] === -1 && labels[p] === value) {
        out[p] = count;
        stack[size++] = p;
      }
    };
    while (size) {
      const p = stack[--size]!;
      const x = p % width;
      if (x > 0) visit(p - 1);
      if (x < width - 1) visit(p + 1);
      if (p >= width) visit(p - width);
      if (p < (height - 1) * width) visit(p + width);
    }
    count++;
  }
  return { labels: out, count };
}
