import { hitRectangle } from './hit-rectangle.js';
import { hitSphere } from './hit-sphere.js';
import { hitCorner } from './hit-corner.js';
export function nearest(ray, scene, limit = Infinity) {
  let best = null;
  for (const o of scene.objects) {
    const hit = o.kind === 'sphere' ? hitSphere(ray, o)
      : o.kind === 'corner' ? hitCorner(ray, o)
        : hitRectangle(ray, o);
    if (hit && hit.t < (best?.t ?? limit)) best = hit;
  }
  return best;
}
