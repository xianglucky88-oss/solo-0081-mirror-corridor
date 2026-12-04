import { add, scale } from './vector.js';
const PAD = 1e-6;
export function bounds(o) {
  if (o.kind === 'sphere') {
    return { min: o.center.map(x => x - o.radius - PAD), max: o.center.map(x => x + o.radius + PAD) };
  }
  const min = [...o.center], max = [...o.center];
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const corner = add(o.center, add(scale(o.right, su * o.halfWidth), scale(o.up, sv * o.halfHeight)));
    for (let i = 0; i < 3; i++) {
      if (corner[i] < min[i]) min[i] = corner[i];
      if (corner[i] > max[i]) max[i] = corner[i];
    }
  }
  return { min: min.map(x => x - PAD), max: max.map(x => x + PAD) };
}
export function within(ray, box, limit) {
  let lo = 0, hi = limit;
  for (let i = 0; i < 3; i++) {
    const d = ray.direction[i], origin = ray.origin[i];
    if (Math.abs(d) < 1e-15) {
      if (origin < box.min[i] || origin > box.max[i]) return false;
      continue;
    }
    let a = (box.min[i] - origin) / d, b = (box.max[i] - origin) / d;
    if (a > b) [a, b] = [b, a];
    if (a > lo) lo = a;
    if (b < hi) hi = b;
    if (lo > hi) return false;
  }
  return true;
}
