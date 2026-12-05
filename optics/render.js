import { trace } from './trace.js';
import { pixelRay } from './perspective.js';
import { toDisplay } from './color.js';
import { tolerance as linearError } from './light.js';
export function render(scene, camera, width, height, depth, error) {
  if (![width, height].every(x => Number.isInteger(x) && x >= 1 && x <= 480) || !Number.isInteger(depth) || depth < 0 || depth > 8) throw Error('画幅或反射次数超出范围');
  const tolerance = linearError(error);
  const pixels = new Uint8ClampedArray(width * height * 4);
  const counts = { sky: 0, surface: 0, limit: 0, reflected: 0 };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const { color, end, bounce } = trace(scene, pixelRay(camera, x, y, width, height), depth, false, tolerance);
    pixels.set([...color.map(toDisplay), 255], (y * width + x) * 4);
    counts[end]++;
    if (bounce) counts.reflected++;
  }
  return { width, height, pixels, counts, depth, tolerance };
}
