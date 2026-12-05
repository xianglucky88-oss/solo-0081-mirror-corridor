import { add, scale, sub, unit } from './vector.js';
import { EPSILON } from './ray.js';
import { nearest } from './nearest.js';
export function lightDirection(hit, scene) {
  const difference = sub(scene.light.position, hit.point);
  const distance = Math.hypot(...difference);
  if (distance < EPSILON) return null;
  const direction = unit(difference);
  const origin = add(hit.point, scale(hit.normal, EPSILON * 4));
  return nearest({ origin, direction }, scene, distance - EPSILON) ? null : direction;
}
// 面灯遮挡：板材与镜片的实料正反两面都遮光，只查着色点到灯面采样之间的线段
export function occluded(ray, scene, limit) {
  const [ox, oy, oz] = ray.origin, [dx, dy, dz] = ray.direction;
  for (const o of scene.objects) {
    if (o.kind === 'sphere') {
      const cx = ox - o.center[0], cy = oy - o.center[1], cz = oz - o.center[2];
      const halfB = cx * dx + cy * dy + cz * dz;
      const discriminant = halfB * halfB - (cx * cx + cy * cy + cz * cz - o.radius * o.radius);
      if (discriminant < 0) continue;
      const root = Math.sqrt(discriminant);
      const near = -halfB - root;
      const t = near > EPSILON ? near : -halfB + root;
      if (t > EPSILON && t < limit) return true;
      continue;
    }
    const [fx, fy, fz] = o.forward;
    const cosine = dx * fx + dy * fy + dz * fz;
    if (Math.abs(cosine) < EPSILON) continue;
    const t = ((o.center[0] - ox) * fx + (o.center[1] - oy) * fy + (o.center[2] - oz) * fz) / cosine;
    if (t <= EPSILON || t >= limit) continue;
    const px = ox + dx * t - o.center[0], py = oy + dy * t - o.center[1], pz = oz + dz * t - o.center[2];
    if (Math.abs(px * o.right[0] + py * o.right[1] + pz * o.right[2]) > o.halfWidth) continue;
    if (Math.abs(px * o.up[0] + py * o.up[1] + pz * o.up[2]) > o.halfHeight) continue;
    return true;
  }
  return false;
}
