import { cross, dot, sub } from './vector.js';
import { pointInCavity, toLocal } from './corner.js';

function pointSegmentDistance(p, a, b) {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  if (len2 < 1e-18) return Math.hypot(...sub(p, a));
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / len2));
  const q = a.map((x, i) => x + ab[i] * t);
  return Math.hypot(...sub(p, q));
}

function pointTriangleDistance(p, a, b, c) {
  const e1 = sub(b, a), e2 = sub(c, a);
  const n = cross(e1, e2);
  const nl2 = dot(n, n);
  if (nl2 < 1e-18) return Math.min(pointSegmentDistance(p, a, b), pointSegmentDistance(p, b, c), pointSegmentDistance(p, c, a));
  // 投影到三角面所在平面
  const planeDist = Math.abs(dot(sub(p, a), n)) / Math.sqrt(nl2);
  const proj = p.map((x, i) => x - n[i] * dot(sub(p, a), n) / nl2);
  // 重心坐标判断投影是否在三角形内
  const d00 = dot(e2, e2), d01 = dot(e2, e1), d11 = dot(e1, e1);
  const vp = sub(proj, a);
  const d20 = dot(vp, e2), d21 = dot(vp, e1);
  const denom = d00 * d11 - d01 * d01;
  const v = (d11 * d20 - d01 * d21) / denom;
  const w = (d00 * d21 - d01 * d20) / denom;
  if (v >= -1e-9 && w >= -1e-9 && v + w <= 1 + 1e-9) return planeDist;
  return Math.min(pointSegmentDistance(p, a, b), pointSegmentDistance(p, b, c), pointSegmentDistance(p, c, a));
}

function pointTetraDistance(o, p) {
  if (pointInCavity(o, p)) return 0;
  const [C, V0, V1, V2] = o.vertices ? [o.corner, ...o.vertices] : [o.corner, ...o.openVertices];
  return Math.min(
    pointTriangleDistance(p, C, V1, V2), // 面 q0=0（镜片0）
    pointTriangleDistance(p, C, V2, V0), // 面 q1=0
    pointTriangleDistance(p, C, V0, V1), // 面 q2=0
    pointTriangleDistance(p, V0, V1, V2)  // 开口面
  );
}

// 线段 p0->p1 与三角面相交（参数 t 沿 p1-p0，要求落在 [0,1]）
function segmentHitsTriangle(p0, p1, a, b, c) {
  const d = sub(p1, p0);
  const e1 = sub(b, a), e2 = sub(c, a);
  const p = cross(d, e2);
  const det = dot(e1, p);
  if (Math.abs(det) < 1e-12) return false;
  const inv = 1 / det;
  const tvec = sub(p0, a);
  const u = dot(tvec, p) * inv;
  if (u < -1e-9 || u > 1 + 1e-9) return false;
  const q = cross(tvec, e1);
  const v = dot(d, q) * inv;
  if (v < -1e-9 || u + v > 1 + 1e-9) return false;
  const t = dot(e2, q) * inv;
  return t >= -1e-9 && t <= 1 + 1e-9;
}

// 线段与有界矩形（双面）相交
function segmentHitsRectangle(p0, p1, r) {
  const d = sub(p1, p0);
  const denom = dot(d, r.forward);
  if (Math.abs(denom) < 1e-12) return false;
  const t = dot(sub(r.center, p0), r.forward) / denom;
  if (t < -1e-9 || t > 1 + 1e-9) return false;
  const q = p0.map((x, i) => x + d[i] * t);
  const disp = sub(q, r.center);
  return Math.abs(dot(disp, r.right)) <= r.halfWidth + 1e-6 &&
    Math.abs(dot(disp, r.up)) <= r.halfHeight + 1e-6;
}

function rectangleCorners(r) {
  const pts = [];
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    pts.push(r.center.map((x, i) => x + r.right[i] * r.halfWidth * su + r.up[i] * r.halfHeight * sv));
  }
  return pts;
}

function tetraEdges(o) {
  const [C, V0, V1, V2] = [o.corner, ...o.vertices];
  return [[C, V0], [C, V1], [C, V2], [V0, V1], [V1, V2], [V2, V0]];
}

function tetraFaces(o) {
  const [C, V0, V1, V2] = [o.corner, ...o.vertices];
  return [[C, V1, V2], [C, V2, V0], [C, V0, V1], [V0, V1, V2]];
}

function assertObjectOutsideCavity(ob, corner) {
  const label = ob.id ?? '未命名物件';
  const reject = reason => { throw Error(`导入被拒绝：物件「${label}」${reason}回归反射器「${corner.id}」的腔体（只允许从开口正穿）；上一次成功导入的场景保持不变`); };

  if (ob.kind === 'sphere') {
    if (pointInCavity(corner, ob.center, 1e-7)) reject('的球心位于');
    if (pointTetraDistance(corner, ob.center) < ob.radius - 1e-7) reject('的球体穿入');
    return;
  }

  if (ob.kind === 'mirror' || ob.kind === 'panel') {
    const corners = rectangleCorners(ob);
    if (corners.some(p => pointInCavity(corner, p, 1e-7)) || pointInCavity(corner, ob.center, 1e-7)) {
      reject('的矩形片伸入');
    }
    const edges = [[corners[0], corners[1]], [corners[1], corners[3]], [corners[3], corners[2]], [corners[2], corners[0]]];
    for (const [a, b] of edges) for (const tri of tetraFaces(corner)) {
      if (segmentHitsTriangle(a, b, ...tri)) reject('的边穿过');
    }
    for (const [a, b] of tetraEdges(corner)) {
      if (segmentHitsRectangle(a, b, ob)) reject('的矩形被腔体棱线穿过');
    }
    return;
  }

  if (ob.kind === 'corner') {
    if (ob === corner) return;
    const pts = [ob.corner, ...ob.vertices];
    if (pts.some(p => pointInCavity(corner, p, 1e-7))) reject('的角点位于');
    for (const [a, b] of tetraEdges(ob)) for (const tri of tetraFaces(corner)) {
      if (segmentHitsTriangle(a, b, ...tri)) reject('的腔体棱边穿过');
    }
  }
}

// 导入场景的全部互斥校验：任何其他物件都不得穿入任一回归器腔体
export function assertCornerClearance(objects) {
  const corners = objects.filter(o => o.kind === 'corner');
  for (const corner of corners) {
    for (const ob of objects) {
      if (ob === corner) continue;
      assertObjectOutsideCavity(ob, corner);
    }
  }
}

// 供核对脚本使用：返回点在腔体内的局部坐标（调试用）
export function cavityLocalCoords(o, p) { return toLocal(o, p); }
