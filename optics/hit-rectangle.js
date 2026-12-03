import { dot, sub, scale } from './vector.js';
import { at, EPSILON } from './ray.js';
export function hitRectangle(ray, o) {
  const cosine = dot(ray.direction, o.forward);
  if (Math.abs(cosine) < EPSILON || (o.kind === 'mirror' && cosine > 0)) return null;
  const t = dot(sub(o.center, ray.origin), o.forward) / cosine;
  if (t <= EPSILON) return null;
  const point = at(ray, t), displacement = sub(point, o.center);
  const u = dot(displacement, o.right), v = dot(displacement, o.up);
  if (Math.abs(u) > o.halfWidth || Math.abs(v) > o.halfHeight) return null;
  return { t, point, uv: [u, v], normal: cosine < 0 ? o.forward : scale(o.forward, -1), object: o };
}
