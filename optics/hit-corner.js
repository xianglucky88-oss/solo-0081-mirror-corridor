import { cross, dot, scale, sub, unit } from './vector.js';
import { at, EPSILON } from './ray.js';
import { EDGE_LAMBDA } from './corner.js';

// 射线与三角面求交（方向无需单位；t 为沿 direction 的参数）。返回重心 u,v（对应 b,c）。
export function rayTriangle(ray, a, b, c) {
  const e1 = sub(b, a), e2 = sub(c, a);
  const p = cross(ray.direction, e2);
  const det = dot(e1, p);
  if (Math.abs(det) < 1e-12) return null;
  const inv = 1 / det;
  const tvec = sub(ray.origin, a);
  const u = dot(tvec, p) * inv;
  if (u < -1e-9 || u > 1 + 1e-9) return null;
  const q = cross(tvec, e1);
  const v = dot(ray.direction, q) * inv;
  if (v < -1e-9 || u + v > 1 + 1e-9) return null;
  const t = dot(e2, q) * inv;
  if (t <= EPSILON) return null;
  const point = at(ray, t);
  let normal = unit(cross(e1, e2));
  if (dot(normal, ray.direction) > 0) normal = scale(normal, -1); // 法线朝向入射侧
  return { t, point, normal, u: Math.max(0, u), v: Math.max(0, v) };
}

function sameEdgeCluster(hits, best) {
  return hits.filter(h => Math.abs(h.t - best.t) <= 1e-6 &&
    Math.hypot(h.point[0] - best.point[0], h.point[1] - best.point[1], h.point[2] - best.point[2]) <= 1e-5);
}

// 对单个回归反射器求最近事件：
//  - 镜内正面 -> part:'mirror'（带 faceIndex/face 镀层）
//  - 擦边/顶点/内部棱角同撞 -> part:'shell', reason:'edge'|'multi-edge'
//  - 镜背或哑光背板/侧壁 -> part:'shell', reason:'back'|'rim'
export function hitCorner(ray, o) {
  const candidates = [];

  for (const tri of o.shell) {
    const h = rayTriangle(ray, tri.a, tri.b, tri.c);
    if (h) candidates.push({ ...h, object: o, part: 'shell', reason: tri.shellKind, faceIndex: tri.faceIndex ?? null });
  }

  const edgeHits = [];
  for (const m of o.mirrors) {
    const [a, b, c] = m.triangle;
    const h = rayTriangle(ray, a, b, c);
    if (!h) continue;
    const lambdas = [1 - h.u - h.v, h.u, h.v];
    if (Math.min(...lambdas) <= EDGE_LAMBDA) {
      const cand = { ...h, object: o, part: 'shell', reason: 'edge', faceIndex: m.index };
      candidates.push(cand);
      edgeHits.push(cand);
      continue;
    }
    if (dot(ray.direction, m.normal) < 0) {
      // 从腔内射向镜片正面（法线 e_i 指向腔内）
      candidates.push({ t: h.t, point: h.point, normal: m.normal, object: o, part: 'mirror', faceIndex: m.index, face: o.faces[m.index] });
    } else {
      // 从背面撞上镜片：只能看哑光外壳
      candidates.push({ ...h, object: o, part: 'shell', reason: 'back', faceIndex: m.index });
    }
  }

  if (!candidates.length) return null;

  // 内部棱角/顶点：两张以上镜片平面在同一最近事件点相交，优先按哑光外壳终止
  const tMin = Math.min(...candidates.map(c => c.t));
  const ref = candidates.find(c => Math.abs(c.t - tMin) <= 1e-6);
  const nearPoint = h => Math.hypot(h.point[0] - ref.point[0], h.point[1] - ref.point[1], h.point[2] - ref.point[2]) <= 1e-5;
  const multi = edgeHits.filter(h => Math.abs(h.t - tMin) <= 1e-6 && nearPoint(h));
  const multiFaces = [...new Set(multi.map(h => h.faceIndex))].sort((a, b) => a - b);
  if (multiFaces.length >= 2) {
    const point = multi[0].point;
    let normal = [0, 0, 0];
    for (const i of multiFaces) normal = normal.map((x, k) => x + o.mirrors[i].normal[k]);
    normal = unit(normal);
    if (dot(normal, ray.direction) > 0) normal = scale(normal, -1);
    return { t: multi[0].t, point, normal, object: o, part: 'shell', reason: 'multi-edge', edgeFaces: multiFaces };
  }

  candidates.sort((x, y) => x.t - y.t);
  const best = candidates[0];

  if (best.part === 'shell' && best.reason === 'edge') {
    const cluster = sameEdgeCluster(edgeHits, best);
    const faces = [...new Set(cluster.map(h => h.faceIndex).concat(best.faceIndex == null ? [] : [best.faceIndex]))].sort((a, b) => a - b);
    return { ...best, reason: faces.length >= 2 ? 'multi-edge' : 'edge', edgeFaces: faces };
  }
  return best;
}
