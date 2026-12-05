import { nearest } from './nearest.js';
import { reflected } from './reflect.js';
import { carry, terminateMirror } from './throughput.js';
import { shade } from './shade.js';
import { multiply } from './color.js';
import { evidence } from './evidence.js';
import { dot, scale } from './vector.js';
import { EPSILON } from './ray.js';
import { openingCrossing } from './corner.js';

function hitBase(hit) {
  return {
    name: hit.object.id,
    kind: hit.object.kind,
    point: hit.point,
    normal: hit.normal,
    t: hit.t,
    uv: hit.uv ?? null,
    part: hit.part ?? null,
    reason: hit.reason ?? null,
    faceIndex: hit.faceIndex ?? null,
    edgeFaces: hit.edgeFaces ?? null
  };
}

// 在当前线段上寻找开口穿越：mode 'in' 为外部正穿入腔，'out' 为离腔。
// 穿越点必须严格位于开口内部且早于下一个表面命中。
function findPortal(ray, hit, scene, mode) {
  for (const o of scene.objects) {
    if (o.kind !== 'corner') continue;
    const cross = openingCrossing(ray, o);
    if (!cross || cross.t <= EPSILON) continue;
    const outward = dot(ray.direction, o.openNormal) > 0;
    if (mode === 'out' ? !outward : outward) continue;
    if (!cross.inside) continue;
    if (hit && !(cross.t < hit.t)) continue;
    return { corner: o.id, point: cross.point, t: cross.t };
  }
  return null;
}

export function trace(scene, ray, limit, inspect = false) {
  const path = [];
  const chain = [];
  let light = [1, 1, 1];
  let current = ray;
  let bounce = 0;
  for (bounce = 0; bounce <= limit; bounce++) {
    let hit = nearest(current, scene);

    // 离腔：先记录实际出口，并把续追射线起点移到出口点，再按原容差找后续场景
    const exit = findPortal(current, hit, scene, 'out');
    if (exit) {
      chain.push({ stage: 'exit', corner: exit.corner, point: exit.point, t: exit.t });
      current = { origin: exit.point, direction: current.direction };
      hit = nearest(current, scene);
    }

    if (!hit) {
      chain.push({ stage: 'sky' });
      return { color: multiply(light, scene.sky), path, chain, end: 'sky', bounce, ray: current };
    }

    // 入腔：本线段在命中腔内表面之前正穿开口内部
    const entry = findPortal(current, hit, scene, 'in');
    if (entry) chain.push({ stage: 'entry', corner: entry.corner, point: entry.point, t: entry.t });

    if (inspect) path.push(evidence(hit));

    const isCornerMirror = hit.object.kind === 'corner' && hit.part === 'mirror';
    const isMirror = hit.object.kind === 'mirror' || isCornerMirror;

    if (!isMirror) {
      chain.push({ stage: 'surface', ...hitBase(hit) });
      return { color: multiply(light, shade(hit, scene)), path, chain, end: 'surface', bounce, ray: current };
    }

    const budgetBefore = limit - bounce;
    if (bounce === limit) {
      // 预算耗完后遇到下一张镜片：沿用旧的截断方式（镜色 ×0.16，不乘镀层）
      const truncated = isCornerMirror ? scale(hit.face.color, 0.16) : terminateMirror(hit.object);
      chain.push({ stage: 'limit', ...hitBase(hit), budgetBefore, note: '反射预算已耗完，按旧镜面截断显示镜色' });
      return { color: multiply(light, truncated), path, chain, end: 'limit', bounce, ray: current };
    }

    // 一次成功反射：扣一次预算并乘本面镀层（普通镜片沿用 color*reflectance）
    const coating = isCornerMirror
      ? { color: hit.face.color, reflectance: hit.face.reflectance }
      : { color: hit.object.color, reflectance: hit.object.reflectance };
    light = multiply(light, scale(coating.color, coating.reflectance));
    chain.push({
      stage: 'mirror', ...hitBase(hit),
      budgetBefore, budgetAfter: budgetBefore - 1, coating
    });
    current = reflected(current, hit);
  }
  // 理论不可达：循环内所有分支均已返回
  chain.push({ stage: 'sky' });
  return { color: multiply(light, scene.sky), path, chain, end: 'sky', bounce, ray: current };
}
