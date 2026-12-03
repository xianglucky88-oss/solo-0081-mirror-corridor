import { add, dot, scale, sub } from './vector.js';
import { EPSILON } from './ray.js';
export function reflected(ray, hit) {
  return { origin: add(hit.point, scale(hit.normal, EPSILON * 4)), direction: sub(ray.direction, scale(hit.normal, 2 * dot(ray.direction, hit.normal))) };
}
