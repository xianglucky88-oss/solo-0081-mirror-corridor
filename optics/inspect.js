import { evaluate } from './evaluate.js';
import { pixelRay } from './perspective.js';
import { toDisplay } from './color.js';
export function inspect(scene, camera, image, x, y) {
  if (![x, y].every(Number.isInteger) || !(x >= 0 && x < image.width && y >= 0 && y < image.height)) throw Error('像素越界');
  const ray = pixelRay(camera, x, y, image.width, image.height);
  // 点查与渲染走同一个确定性求值器：同一画面可被精确复算。
  const result = evaluate(scene, ray, image.depth);
  return { x, y, ray, ...result, rgb: result.color.map(toDisplay) };
}
