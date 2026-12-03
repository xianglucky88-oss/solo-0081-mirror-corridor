import { dot, scale, sub, unit } from './vector.js';
import { at, EPSILON } from './ray.js';
export function hitSphere(ray, o) {
  const offset = sub(ray.origin, o.center);
  const halfB = dot(offset, ray.direction), c = dot(offset, offset) - o.radius ** 2;
  const discriminant = halfB ** 2 - c;
  if (discriminant < 0) return null;
  const root = Math.sqrt(discriminant);
  const near = -halfB - root;
  const t = near > EPSILON ? near : -halfB + root;
  if (t <= EPSILON) return null;
  const point = at(ray, t);
  const outward = unit(sub(point, o.center));
  return { t, point, normal: dot(outward, ray.direction) > 0 ? scale(outward, -1) : outward, object: o };
}
