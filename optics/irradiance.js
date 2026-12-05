import { add, dot, scale, sub } from './vector.js';
import { EPSILON } from './ray.js';
import { occluded } from './shadow.js';
// 线性颜色误差对应的灯面每维采样格数：误差越小积分越细，结果随之收敛
export function gridSize(tolerance) {
  return Math.min(240, Math.max(4, Math.ceil(0.6 / tolerance)));
}
// 矩形面灯在着色点的直射：灯面均匀发光且只照亮法线一侧，
// 按实际可见的灯面部分积分，含双方朝向余弦与距离平方衰减
export function rectLight(hit, scene, n) {
  const light = scene.light;
  if (dot(sub(hit.point, light.center), light.forward) <= 0) return [0, 0, 0];
  const du = light.halfWidth * 2 / n, dv = light.halfHeight * 2 / n, cell = du * dv;
  const origin = add(hit.point, scale(hit.normal, EPSILON * 4));
  const sum = [0, 0, 0];
  for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) {
    const u = -light.halfWidth + (ix + 0.5) * du;
    const v = -light.halfHeight + (iy + 0.5) * dv;
    const sample = add(light.center, add(scale(light.right, u), scale(light.up, v)));
    const toSample = sub(sample, hit.point);
    const squared = dot(toSample, toSample);
    const distance = Math.sqrt(squared);
    const receive = dot(hit.normal, toSample) / distance;
    if (receive <= 0) continue;
    const emit = -dot(light.forward, toSample) / distance;
    if (emit <= 0) continue;
    const toward = sub(sample, origin);
    const reach = Math.hypot(...toward);
    if (occluded({ origin, direction: scale(toward, 1 / reach) }, scene, reach - EPSILON)) continue;
    const weight = cell * emit * receive / squared;
    sum[0] += light.color[0] * weight;
    sum[1] += light.color[1] * weight;
    sum[2] += light.color[2] * weight;
  }
  return sum;
}
