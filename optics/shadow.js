import { add, scale, sub, unit } from './vector.js';
import { EPSILON } from './ray.js';
import { nearest } from './nearest.js';
export function lightDirection(hit, scene) {
  const difference = sub(scene.light, hit.point);
  const distance = Math.hypot(...difference);
  if (distance < EPSILON) return null;
  const direction = unit(difference);
  const origin = add(hit.point, scale(hit.normal, EPSILON * 4));
  return nearest({ origin, direction }, scene, distance - EPSILON) ? null : direction;
}
