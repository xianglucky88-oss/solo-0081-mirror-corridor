import { add, dot, scale, sub, unit } from './vector.js';
import { EPSILON } from './ray.js';
import { hitSphere } from './hit-sphere.js';
// 遮挡判断里矩形双面都有效：镜片背面同样挡光
function hitEitherSide(ray, o) {
  const cosine = dot(ray.direction, o.forward);
  if (Math.abs(cosine) < EPSILON) return null;
  const t = dot(sub(o.center, ray.origin), o.forward) / cosine;
  if (t <= EPSILON) return null;
  const point = add(ray.origin, scale(ray.direction, t));
  const displacement = sub(point, o.center);
  if (Math.abs(dot(displacement, o.right)) > o.halfWidth || Math.abs(dot(displacement, o.up)) > o.halfHeight) return null;
  return t;
}
// 两段各自的起终点留出余量、互不遮挡；中间碰到原场景物件即挡住
export function blocked(scene, from, to) {
  const difference = sub(to, from);
  const distance = Math.hypot(...difference);
  const margin = EPSILON * 4;
  if (distance <= margin * 2) return false;
  const direction = unit(difference);
  const ray = { origin: add(from, scale(direction, margin)), direction };
  const limit = distance - margin * 2;
  for (const o of scene.objects) {
    const t = o.kind === 'sphere' ? hitSphere(ray, o)?.t : hitEitherSide(ray, o);
    if (t != null && t < limit) return true;
  }
  return false;
}
