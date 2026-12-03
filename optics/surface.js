import { scale } from './vector.js';
export function diffuseColor(hit) {
  const { checker, color } = hit.object;
  if (!checker || !hit.uv) return color;
  const [u, v] = hit.uv;
  const odd = Math.abs((Math.floor(u / checker) + Math.floor(v / checker)) % 2);
  return scale(color, odd ? 0.43 : 1);
}
