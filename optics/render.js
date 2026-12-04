import { evaluate } from './evaluate.js';
import { pixelRay } from './perspective.js';
import { toDisplay } from './color.js';
export function render(scene, camera, width, height, depth) {
  if (![width, height].every(x => Number.isInteger(x) && x >= 1 && x <= 480) || !Number.isInteger(depth) || depth < 0 || depth > 8) throw Error('画幅或反射次数超出范围');
  const pixels = new Uint8ClampedArray(width * height * 4);
  const counts = { sky: 0, surface: 0, limit: 0, reflected: 0 };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const result = evaluate(scene, pixelRay(camera, x, y, width, height), depth);
    pixels.set([...result.color.map(toDisplay), 255], (y * width + x) * 4);
    counts[result.end]++;
    if (result.bounce) counts.reflected++;
  }
  return { width, height, pixels, counts, depth };
}
