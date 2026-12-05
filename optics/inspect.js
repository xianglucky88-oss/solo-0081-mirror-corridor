import { trace } from './trace.js';
import { pixelRay } from './perspective.js';
import { toDisplay } from './color.js';
export function inspect(scene, camera, image, x, y) {
  if (![x, y].every(Number.isInteger) || !(x >= 0 && x < image.width && y >= 0 && y < image.height)) throw Error('像素越界');
  const ray = pixelRay(camera, x, y, image.width, image.height);
  const result = trace(scene, ray, image.depth, true, Boolean(image.accumulate));
  return { x, y, ray, ...result, rgb: result.color.map(toDisplay) };
}
