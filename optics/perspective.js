import { add, scale, unit } from './vector.js';
export function pixelRay(camera, x, y, width, height) {
  const u = (2 * (x + 0.5) / width - 1) * camera.tangent * width / height;
  const v = (1 - 2 * (y + 0.5) / height) * camera.tangent;
  return { origin: camera.position, direction: unit(add(camera.forward, add(scale(camera.right, u), scale(camera.up, v)))) };
}
