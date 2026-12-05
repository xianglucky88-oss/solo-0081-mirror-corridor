import { add, cross, dot, scale, sub, unit } from './vector.js';
import { number, triplet } from './validate.js';
import { at, EPSILON } from './ray.js';

// 口边/棱角判定的重心坐标容差（相对三角形）与开口内部容差
export const EDGE_LAMBDA = 1e-6;
export const PORTAL_LAMBDA = 1e-9;
const ORTHO_TOL = 1e-6;
const SHELL_RATIO = 0.035;
const SHELL_MIN = 0.012;
const SHELL_MAX = 0.09;

function rotateAround(v, axis, angle) {
  const k = unit(axis);
  const c = Math.cos(angle), s = Math.sin(angle);
  const kxv = cross(k, v);
  const kdv = dot(k, v);
  return add(add(scale(v, c), scale(kxv, s)), scale(k, kdv * (1 - c)));
}

// 由开口外法向（e0+e1+e2 的方向）与绕该法向的滚转角构造右手正交三轴
export function axesFromOpening(normal, rollDeg = 0) {
  const n = unit(triplet(normal, -10, 10, '开口方向'));
  const n0 = unit([1, 1, 1]);
  const roll = Number.isFinite(rollDeg) ? rollDeg * Math.PI / 180 : 0;
  const canonical = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const rolled = canonical.map(c => rotateAround(c, n0, roll));
  const axis = cross(n0, n);
  const sinAngle = Math.hypot(...axis);
  let map = v => v;
  if (sinAngle > 1e-10) {
    const k = scale(axis, 1 / sinAngle);
    const angle = Math.acos(Math.max(-1, Math.min(1, dot(n0, n))));
    map = v => rotateAround(v, k, angle);
  } else if (dot(n0, n) < 0) {
    // 反向：绕任意垂直轴转 180°
    const helper = Math.abs(n0[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const k = unit(cross(n0, helper));
    map = v => rotateAround(v, k, Math.PI);
  }
  return rolled.map(v => unit(map(v)));
}

export function toLocal(o, p) {
  const d = sub(p, o.corner);
  return o.e.map(axis => dot(d, axis));
}

export function toWorld(o, q) {
  let p = o.corner;
  for (let i = 0; i < 3; i++) p = add(p, scale(o.e[i], q[i]));
  return p;
}

// 点是否在腔内四面体（q_i>=0 且 q0+q1+q2<=side），margin 为世界距离余量
export function pointInCavity(o, p, margin = 0) {
  const q = toLocal(o, p);
  return q[0] >= -margin && q[1] >= -margin && q[2] >= -margin &&
    q[0] + q[1] + q[2] <= o.side + margin * Math.SQRT2;
}

// 射线与开口三角面（背对公共角点的那一面）所在平面的交点及重心坐标
export function openingCrossing(ray, o) {
  const n = o.openNormal;
  const denom = dot(ray.direction, n);
  if (Math.abs(denom) < 1e-12) return null;
  const t = dot(sub(o.openCenter, ray.origin), n) / denom;
  if (!Number.isFinite(t)) return null;
  const point = at(ray, t);
  const q = toLocal(o, point);
  const bary = q.map(x => x / o.side); // 开口顶点 V_i = C + side*e_i
  return {
    t, point, bary,
    inside: bary.every(lambda => Number.isFinite(lambda) && lambda > PORTAL_LAMBDA) &&
      Math.abs(bary.reduce((a, b) => a + b, 0) - 1) < 1e-6
  };
}

// 腔内路径的解析规划器：仅用于布置样景与核对脚本，生产追迹走 hitCorner/trace
// entry/dir 均为局部坐标；返回依次发生的边界事件
export function planCornerPath(side, entry, dir) {
  let P = [...entry];
  let d = unit(dir);
  const events = [];
  for (let step = 0; step < 12; step++) {
    let best = null;
    for (let i = 0; i < 3; i++) {
      if (d[i] < -1e-12) {
        const t = P[i] / (-d[i]);
        if (t > 1e-9 && (!best || t < best.t)) best = { t, type: 'face', index: i };
      }
    }
    const sumP = P[0] + P[1] + P[2];
    const sumD = d[0] + d[1] + d[2];
    if (Math.abs(sumD) > 1e-12) {
      const t = (side - sumP) / sumD;
      if (t > 1e-9 && (!best || t < best.t)) best = { t, type: 'open' };
    }
    if (!best) break;
    const Q = P.map((x, i) => x + d[i] * best.t);
    if (best.type === 'open') {
      events.push({ kind: 'exit', pointLocal: Q, t: best.t });
      break;
    }
    const i = best.index;
    const j = (i + 1) % 3, k = (i + 2) % 3;
    if (Q[j] < -1e-7 || Q[k] < -1e-7 || Q[j] + Q[k] > side + 1e-7) {
      events.push({ kind: 'miss', face: i, pointLocal: Q });
      break;
    }
    const coincident = [0, 1, 2].filter(x => x !== i && Math.abs(Q[x]) < 1e-7);
    if (coincident.length) {
      events.push({ kind: 'edge', faces: [i, ...coincident], pointLocal: Q, t: best.t });
      break;
    }
    events.push({ kind: 'mirror', face: i, pointLocal: Q, t: best.t });
    d = d.map((x, idx) => idx === i ? -x : x);
    P = Q.map(x => x);
    P[i] = EPSILON * 4; // 与生产反射的出射偏移一致
  }
  return { events, directionOut: d };
}

function readFaces(o) {
  const raw = o.faces ?? o.mirrors ?? o.lenses;
  if (!Array.isArray(raw) || raw.length !== 3) throw Error('回归反射器需要三张三角镜片 faces（各含 color 与 reflectance）');
  return raw.map((f, i) => {
    if (!f || typeof f !== 'object') throw Error(`第 ${i + 1} 张镜片配置无效`);
    const color = triplet(f.color, 0, 1, `第 ${i + 1} 张镜片颜色`);
    const reflectance = number(f.reflectance, 0.05, 1, `第 ${i + 1} 张镜片反射率`);
    return { color, reflectance };
  });
}

// 空心回归反射器（角锥/三面直角棱镜腔）：
// 公共角点 corner=C；e[0..2] 为三根两两垂直的单位方向，沿它们取边长 side 得开口三顶点；
// 三张三角镜片分别位于局部平面 q_i=0（互相垂直），背对 C 的三角面 q0+q1+q2=side 为开口。
export function corner(o) {
  if (!o || typeof o.id !== 'string' || !o.id.trim()) throw Error('回归反射器需要非空且唯一的 id');
  const C = triplet(o.corner ?? o.common ?? o.center, -20, 20, '公共角点');
  const rawAxes = o.axes ?? o.directions;
  if (!Array.isArray(rawAxes) || rawAxes.length !== 3) throw Error('回归反射器需要三根互相垂直的单位方向 axes');
  const e = rawAxes.map((a, i) => unit(triplet(a, -10, 10, `第 ${i + 1} 根方向`)));
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    if (Math.abs(dot(e[i], e[j])) > ORTHO_TOL) throw Error('三根方向必须两两垂直');
  }
  const side = number(o.side ?? o.length ?? o.edge, 0.05, 12, '边长');
  const faces = readFaces(o);
  const shellColor = o.shellColor ?? o.color ?? [0.11, 0.10, 0.16];
  const color = triplet(shellColor, 0, 1, '哑光外壳颜色');
  const thickness = o.shellThickness == null
    ? Math.min(SHELL_MAX, Math.max(SHELL_MIN, side * SHELL_RATIO))
    : number(o.shellThickness, 0.004, 0.5, '外壳厚度');

  const V = [0, 1, 2].map(i => add(C, scale(e[i], side))); // 开口顶点 V_i = C + side*e_i
  const sumE = add(add(e[0], e[1]), e[2]);
  const openNormal = unit(sumE); // 指向开口外侧（腔内 q0+q1+q2 <= side）
  const openCenter = add(C, scale(sumE, side / 3));

  const mirrors = [0, 1, 2].map(i => {
    const j = (i + 1) % 3, k = (i + 2) % 3;
    return { index: i, ...faces[i], normal: e[i], triangle: [C, V[j], V[k]] };
  });

  // 哑光外壳：每张镜片的背板三角 + 三条厚边侧壁（均为哑光三角面）
  const shell = [];
  for (const m of mirrors) {
    const [A, B, D] = m.triangle;
    const outward = scale(m.normal, -1);
    const h = thickness;
    const Ab = add(A, scale(outward, h)), Bb = add(B, scale(outward, h)), Db = add(D, scale(outward, h));
    shell.push({ a: Ab, b: Bb, c: Db, shellKind: 'back', faceIndex: m.index });
    const edges = [[A, B, Ab, Bb], [B, D, Bb, Db], [D, A, Db, Ab]];
    for (const [p, q, pb, qb] of edges) {
      shell.push({ a: p, b: q, c: qb, shellKind: 'rim', faceIndex: m.index });
      shell.push({ a: p, b: qb, c: pb, shellKind: 'rim', faceIndex: m.index });
    }
  }

  return {
    id: o.id, kind: 'corner', color,
    corner: C, e, side, thickness, faces,
    vertices: V, openNormal, openCenter, mirrors, shell
  };
}
