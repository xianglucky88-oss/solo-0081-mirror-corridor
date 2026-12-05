import { add, dot, scale, sub } from './vector.js';
const EPS = 1e-9;
const cornerAt = (rect, su, sv) => add(rect.center, add(scale(rect.right, su * rect.halfWidth), scale(rect.up, sv * rect.halfHeight)));
const cornersOf = rect => [cornerAt(rect, 1, 1), cornerAt(rect, 1, -1), cornerAt(rect, -1, 1), cornerAt(rect, -1, -1)];
const local = (rect, p) => {
  const rel = sub(p, rect.center);
  return [dot(rel, rect.right), dot(rel, rect.up)];
};
// 矩形与另一矩形所在平面的交线；共面返回 'coplanar'，不相交返回 null
function planeSection(rect, plane) {
  const corners = cornersOf(rect);
  const d = corners.map(p => dot(sub(p, plane.center), plane.forward));
  if (d.every(x => x > EPS) || d.every(x => x < -EPS)) return null;
  if (d.every(x => Math.abs(x) <= EPS)) return 'coplanar';
  const points = [];
  for (const [i, j] of [[0, 1], [2, 3], [0, 2], [1, 3]]) {
    if (Math.abs(d[i]) <= EPS) points.push(corners[i]);
    if ((d[i] < -EPS && d[j] > EPS) || (d[i] > EPS && d[j] < -EPS)) {
      const t = d[i] / (d[i] - d[j]);
      points.push(add(corners[i], scale(sub(corners[j], corners[i]), t)));
    }
  }
  const unique = [];
  for (const p of points) if (!unique.some(q => Math.hypot(...sub(p, q)) <= 1e-7)) unique.push(p);
  if (unique.length < 2) return unique.length ? [unique[0], unique[0]] : null;
  let a = unique[0], b = unique[1], best = -1;
  for (const p of unique) for (const q of unique) {
    const dist = Math.hypot(...sub(p, q));
    if (dist > best) { best = dist; a = p; b = q; }
  }
  return [a, b];
}
// 线段与矩形是否相交（在矩形局部二维坐标中裁剪）
function segmentRect(rect, a, b) {
  const [u0, v0] = local(rect, a), [u1, v1] = local(rect, b);
  const du = u1 - u0, dv = v1 - v0;
  let enter = 0, exit = 1;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > exit) return false; if (t > enter) enter = t; }
    else { if (t < enter) return false; if (t < exit) exit = t; }
    return true;
  };
  return clip(-du, u0 + rect.halfWidth) && clip(du, rect.halfWidth - u0)
    && clip(-dv, v0 + rect.halfHeight) && clip(dv, rect.halfHeight - v0) && enter <= exit;
}
// 共面矩形的二维重叠检测
function coplanarOverlap(a, b) {
  const c = local(a, b.center);
  const bR = [dot(b.right, a.right), dot(b.right, a.up)];
  const bU = [dot(b.up, a.right), dot(b.up, a.up)];
  return [[1, 0], [0, 1], bR, bU].every(([x, y]) => {
    const ra = a.halfWidth * Math.abs(x) + a.halfHeight * Math.abs(y);
    const rb = b.halfWidth * Math.abs(x * bR[0] + y * bR[1]) + b.halfHeight * Math.abs(x * bU[0] + y * bU[1]);
    return Math.abs(c[0] * x + c[1] * y) <= ra + rb + EPS;
  });
}
export function rectsCross(a, b) {
  const sectionA = planeSection(a, b);
  const sectionB = planeSection(b, a);
  if (sectionA === 'coplanar' || sectionB === 'coplanar') return coplanarOverlap(a, b);
  return Boolean((sectionA && segmentRect(b, sectionA[0], sectionA[1])) || (sectionB && segmentRect(a, sectionB[0], sectionB[1])));
}
export function rectSphereCross(rect, sphere) {
  const rel = sub(sphere.center, rect.center);
  const u = Math.max(-rect.halfWidth, Math.min(rect.halfWidth, dot(rel, rect.right)));
  const v = Math.max(-rect.halfHeight, Math.min(rect.halfHeight, dot(rel, rect.up)));
  const closest = add(rect.center, add(scale(rect.right, u), scale(rect.up, v)));
  const d = sub(sphere.center, closest);
  return dot(d, d) <= sphere.radius * sphere.radius + EPS;
}
