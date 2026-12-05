import { trace } from './trace.js';
import { pixelRay } from './perspective.js';
import { toDisplay } from './color.js';
export function render(scene, camera, width, height, depth, accumulate = false) {
  if (![width, height].every(x => Number.isInteger(x) && x >= 1 && x <= 480) || !Number.isInteger(depth) || depth < 0 || depth > 8) throw Error('画幅或反射次数超出范围');
  const pixels = new Uint8ClampedArray(width * height * 4);
  const counts = { sky: 0, surface: 0, limit: 0, reflected: 0 };
  if (accumulate) Object.assign(counts, { loop: 0, loopInfinite: 0, loopFiniteColor: [0, 0, 0] });
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const { color, end, bounce, loop } = trace(scene, pixelRay(camera, x, y, width, height), depth, false, accumulate);
    pixels.set([...color.map(toDisplay), 255], (y * width + x) * 4);
    counts[end]++;
    if (bounce) counts.reflected++;
    if (accumulate && end === 'loop') {
      if (loop.infinite.some(Boolean)) counts.loopInfinite++;
      else for (let ch = 0; ch < 3; ch++) if (color[ch] > 0) counts.loopFiniteColor[ch]++;
    }
  }
  return { width, height, pixels, counts, depth, accumulate };
}
