import { add, dot, scale } from './vector.js';
import { diffuseColor } from './surface.js';
import { lightDirection } from './shadow.js';
import { projection } from './projector.js';
export function shade(hit, scene, detail) {
  const lit = lightDirection(hit, scene);
  const illumination = 0.2 + (lit ? 0.8 * Math.max(0, dot(hit.normal, lit)) : 0);
  let color = scale(diffuseColor(hit), illumination);
  const extra = projection(hit, scene);
  if (extra) {
    if (detail) detail.pattern = extra.info;
    if (extra.color) color = add(color, extra.color);
  }
  return color;
}
