import { cross, unit } from './vector.js';
export function basis(normal, up) {
  const forward = unit(normal);
  const right = unit(cross(up, forward));
  return { forward, right, up: cross(forward, right) };
}
