import { dot, scale } from './vector.js';
import { diffuseColor } from './surface.js';
import { lightDirection } from './shadow.js';
export function shade(hit, scene) {
  const lit = lightDirection(hit, scene);
  const illumination = 0.2 + (lit ? 0.8 * Math.max(0, dot(hit.normal, lit)) : 0);
  return scale(diffuseColor(hit), illumination);
}
