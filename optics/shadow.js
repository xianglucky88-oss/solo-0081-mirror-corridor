import { add, dot, scale, sub, unit } from './vector.js';
import { EPSILON } from './ray.js';
import { allHits } from './nearest.js';
import { lightIncidentFace, sideTransmission } from './coating.js';

// 漫射照明的环境底亮与直射强度，保持原有取值。
export const AMBIENT = 0.2;
export const DIRECT_STRENGTH = 0.8;
// 同一距离判定容差：共面/同距镀层只让场景顺序最靠前的对象生效。
export const SAME_DISTANCE_EPS = 1e-6;

// 计算着色点到灯的现有灯段：段内每个物件按距离依次参与，
// 实物与未设透光比例的镀层遮断直射光；背镀镜按“从灯过来”的入射面取比例，
// 不同距离的镀层透光率连乘；同距命中只保留原顺序优先者。
export function directLight(hit, scene) {
  const difference = sub(scene.light, hit.point);
  const distance = Math.hypot(...difference);
  const report = {
    direction: null,
    distance,
    ndotl: 0,
    transmission: 1,
    blocked: false,
    chain: [],
    ambient: AMBIENT,
    directStrength: DIRECT_STRENGTH
  };
  if (distance < EPSILON) return report;
  const direction = unit(difference); // 着色点 → 灯（与光实际传播方向相反）
  report.direction = direction;
  report.ndotl = Math.max(0, dot(hit.normal, direction));

  const origin = add(hit.point, scale(hit.normal, EPSILON * 4));
  const ray = { origin, direction };
  const hits = allHits(ray, scene, distance - EPSILON);

  // 按距离分层，同距（容差内）合并为一层。
  const layers = [];
  for (const h of hits) {
    const layer = layers[layers.length - 1];
    if (layer && Math.abs(h.t - layer.t) <= SAME_DISTANCE_EPS) layer.members.push(h);
    else layers.push({ t: h.t, members: [h] });
  }

  let total = 1;
  for (const layer of layers) {
    // 稳定排序后同层成员已按对象原顺序排列，第一个即优先者。
    const h = layer.members[0];
    const o = h.object;
    const entry = {
      id: o.id,
      name: o.id,
      kind: o.kind,
      distance: h.t,
      objectIndex: h.index,
      face: null,
      lightFace: null,
      transmission: null,
      action: 'block'
    };
    if (o.kind === 'mirror') {
      const face = lightIncidentFace(direction, o);
      const ratio = sideTransmission(o, face);
      entry.face = face;          // 灯段上实际采用的入射面（从灯侧认定）
      entry.lightFace = face;
      entry.transmission = ratio;
      if (ratio <= 0) {
        entry.action = 'block';    // 未设比例或缺省 0：按不透光遮断
        report.chain.push(entry);
        report.blocked = true;
        total = 0;
        break;
      }
      entry.action = ratio >= 1 ? 'pass' : 'attenuate';
      total *= ratio;              // 不同距离的镀层共同减弱
      report.chain.push(entry);
    } else {
      entry.action = 'block';      // 球体、平板等实物一律挡灯
      report.chain.push(entry);
      report.blocked = true;
      total = 0;
      break;
    }
  }
  report.transmission = total;
  return report;
}

// 兼容旧调用：返回指向灯的方向；直射光被完全遮断时返回 null。
export function lightDirection(hit, scene) {
  const report = directLight(hit, scene);
  return report.blocked || report.transmission <= 0 ? null : report.direction;
}
