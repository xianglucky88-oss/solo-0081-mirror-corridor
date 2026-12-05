import { dot, scale } from './vector.js';
import { diffuseColor } from './surface.js';
import { lightDirection } from './shadow.js';
import { gridSize, rectLight } from './irradiance.js';
import { tolerance as linearError } from './light.js';
export function shade(hit, scene, error) {
  const base = diffuseColor(hit);
  if (scene.light.shape === 'rect') {
    const direct = rectLight(hit, scene, gridSize(linearError(error)));
    return base.map((channel, i) => channel * (0.2 + direct[i]));
  }
  const lit = lightDirection(hit, scene);
  const illumination = 0.2 + (lit ? 0.8 * Math.max(0, dot(hit.normal, lit)) : 0);
  return scale(base, illumination);
}
