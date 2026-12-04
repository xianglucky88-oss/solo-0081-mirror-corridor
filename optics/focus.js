import { dot, sub } from './vector.js';
import { trace } from './trace.js';

export const LOCK_POINT_TOLERANCE = 0.02;
export const FRONT_EPSILON = 1e-6;

/**
 * 把对焦点沿有序镜路逐面反折叠，得到它在相机一侧的虚像。
 * mirrors 为光线从眼点出发、依次命中的镜片 id（允许重复）。
 * 折叠顺序与命中顺序相反：先折最后一面镜，再折第一面。
 */
export function virtualImage(point, mirrors) {
  let virtual = [...point];
  for (let i = mirrors.length - 1; i >= 0; i--) {
    const mirror = mirrors[i];
    const n = mirror.forward;
    const delta = sub(virtual, mirror.center);
    const k = 2 * dot(delta, n);
    virtual = virtual.map((x, axis) => x - k * n[axis]);
  }
  return virtual;
}

function fail(reason, detail = {}) {
  return { locked: false, reason, ...detail };
}

/**
 * 锁焦判定（纯函数，换机位或挪动镜片后重新调用即可重新判断）。
 *
 * selection: { panelId: 对焦点所在平板 id, point: [x,y,z], mirrors: [镜 id 有序] }
 * depth:     原渲染的反射预算（render/inspect 使用的 depth）。
 *
 * 只有同时满足：
 *  1. 孔径中心（原眼点）发出的视线能在反射预算内，按 mirrors 顺序
 *     从这些有限镜片的正面依次命中，并确实到达平板上的指定点；
 *  2. 该点经镜路折叠后的虚像位于相机光轴前方（dot(V-E, forward) > 0）；
 * 才算锁焦。空镜路表示直看。
 */
export function lockFocus(scene, camera, selection, depth = 4) {
  if (!selection || typeof selection !== 'object') return fail('no-selection');
  const { panelId, point, mirrors = [] } = selection;
  if (!Array.isArray(point) || point.length !== 3 || !point.every(Number.isFinite)) {
    return fail('bad-point');
  }
  if (!Array.isArray(mirrors) || mirrors.some(id => typeof id !== 'string')) {
    return fail('bad-path');
  }
  const panel = scene.objects.find(o => o.id === panelId);
  if (!panel || panel.kind !== 'panel') return fail('no-target-panel', { panelId });

  // 对焦点必须真的落在这块有限平板上（允许极小数值误差）。
  const displacement = sub(point, panel.center);
  const u = dot(displacement, panel.right);
  const v = dot(displacement, panel.up);
  if (Math.abs(u) > panel.halfWidth + 1e-6 || Math.abs(v) > panel.halfHeight + 1e-6) {
    return fail('point-off-panel', { panelId, uv: [u, v] });
  }

  const mirrorObjs = [];
  for (const id of mirrors) {
    const mirror = scene.objects.find(o => o.id === id);
    if (!mirror || mirror.kind !== 'mirror') return fail('bad-path-mirror', { mirrorId: id });
    mirrorObjs.push(mirror);
  }

  const virtual = virtualImage(point, mirrorObjs);
  const axisDepth = dot(sub(virtual, camera.position), camera.forward);
  if (!(axisDepth > FRONT_EPSILON)) {
    return fail('virtual-behind-camera', { virtual, axisDepth });
  }
  const length = Math.hypot(...sub(virtual, camera.position));
  if (!(length > 1e-8)) return fail('virtual-at-eye', { virtual });
  const direction = sub(virtual, camera.position).map(x => x / length);

  // 用生产追踪器复算中央视线：遮挡、镜缘、正面、反射预算与成图完全同一条代码路径。
  const result = trace(scene, { origin: [...camera.position], direction }, depth, true);
  const evidences = result.path;
  const hitMirrorIds = evidences.filter(e => e.kind === 'mirror').map(e => e.name);

  if (result.end === 'sky') {
    return fail('central-missed-scene', { virtual, direction, trace: result });
  }
  if (result.end === 'limit') {
    return fail('reflection-budget', { expected: mirrors, actual: hitMirrorIds, trace: result });
  }
  if (hitMirrorIds.length !== mirrors.length || hitMirrorIds.some((id, i) => id !== mirrors[i])) {
    return fail('chain-mismatch', { expected: mirrors, actual: hitMirrorIds, trace: result });
  }
  const terminal = evidences[evidences.length - 1];
  if (!terminal || terminal.kind !== 'panel' || terminal.name !== panelId) {
    return fail('wrong-terminal', { expectedPanel: panelId, terminal, trace: result });
  }
  const pointError = Math.hypot(...sub(terminal.point, point));
  if (pointError > LOCK_POINT_TOLERANCE) {
    return fail('point-not-reached', { point, reached: terminal.point, pointError, trace: result });
  }

  return {
    locked: true,
    reason: 'locked',
    selection: { panelId, point: [...point], mirrors: [...mirrors] },
    virtual,
    direction,
    axisDepth,
    pointError,
    central: result,
    chain: evidences
  };
}

/** 焦平面：穿过虚像、垂直于相机光轴。返回针孔射线与该平面的交点参数/点。 */
export function focalPlaneIntersection(camera, virtual, rayDirection) {
  const denominator = dot(rayDirection, camera.forward);
  if (Math.abs(denominator) < 1e-12) return null;
  const t = dot(sub(virtual, camera.position), camera.forward) / denominator;
  if (t <= 0) return null;
  return { t, point: camera.position.map((x, i) => x + rayDirection[i] * t) };
}
