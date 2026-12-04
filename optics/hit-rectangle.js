import { dot, sub, scale } from './vector.js';
import { at, EPSILON } from './ray.js';
import { backFaceEnabled, observationFace } from './coating.js';
export function hitRectangle(ray, o) {
  const cosine = dot(ray.direction, o.forward);
  // 老镜（无背面镀层）只接受从正面入射；配了背面镀层的镜两面都在同一矩形范围内命中。
  if (Math.abs(cosine) < EPSILON || (o.kind === 'mirror' && cosine > 0 && !backFaceEnabled(o))) return null;
  const t = dot(sub(o.center, ray.origin), o.forward) / cosine;
  if (t <= EPSILON) return null;
  const point = at(ray, t), displacement = sub(point, o.center);
  const u = dot(displacement, o.right), v = dot(displacement, o.up);
  if (Math.abs(u) > o.halfWidth || Math.abs(v) > o.halfHeight) return null;
  const normal = cosine < 0 ? o.forward : scale(o.forward, -1);
  return {
    t, point, uv: [u, v], normal,
    face: o.kind === 'mirror' ? observationFace(ray.direction, o) : null,
    object: o
  };
}
