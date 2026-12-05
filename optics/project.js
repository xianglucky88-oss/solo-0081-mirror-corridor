import { dot, sub } from './vector.js';

// 与 perspective.pixelRay 互逆的世界点 -> 画幅像素投影（像素中心约定一致）
export function projectPoint(camera, point, width, height) {
  const view = sub(point, camera.position);
  const depth = dot(view, camera.forward);
  if (!(depth > 1e-6)) return null;
  const xc = dot(view, camera.right);
  const yc = dot(view, camera.up);
  const ndcX = xc / (depth * camera.tangent * width / height);
  const ndcY = yc / (depth * camera.tangent);
  const x = (ndcX + 1) * width / 2 - 0.5;
  const y = (1 - ndcY) * height / 2 - 0.5;
  return { x, y, depth, visible: x >= -8 && x <= width + 7 && y >= -8 && y <= height + 7 };
}
