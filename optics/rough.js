import { add, cross, dot, scale, sub, unit } from './vector.js';
import { reflected } from './reflect.js';

// 粗糙镜相对理想反射的最大偏转角 = roughness * 10 度。
export const ROUGH_MAX_ANGLE_DEG = 10;
export const ROUGH_MAX_ANGLE = (ROUGH_MAX_ANGLE_DEG * Math.PI) / 180;
// 核心区：偏离理想方向不到最大角度的两成。
export const INNER_RHO = 0.2;
// 外环带：最大角度的八成到十成。
export const OUTER_RHO_MIN = 0.8;
// 镜片局部上/下/左/右方位窗的半宽。
export const AZIMUTH_WINDOW = (15 * Math.PI) / 180;

// 粗糙度入参校验：未填或 null 视为 0（原光面）；越界按无效场景处理。
export function parseRoughness(value) {
  if (value === undefined || value === null) return 0;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw Error('粗糙度 roughness 需要是 0 到 1 之间的数值');
  }
  return value;
}

// 确定性角域份额表。
// 每个域是一个“实际送入的角域”：share 是该域带走的线性份额，
// 代表方向取域中心（rho = 偏角 / 最大偏角，phi 以镜片局部 right/up 为方位轴）。
// 表关于局部左右、上下严格对称；份额合计为 1（正对单面时全部方向有效）。
const DOMAIN_TABLE = [
  { rho: 0.0, phi: 0, share: 0.56, sector: 'center', label: '中心' },
  { rho: 0.5, phi: 0, share: 0.05, sector: 'right', label: '右' },
  { rho: 0.5, phi: Math.PI / 2, share: 0.05, sector: 'up', label: '上' },
  { rho: 0.5, phi: Math.PI, share: 0.05, sector: 'left', label: '左' },
  { rho: 0.5, phi: (3 * Math.PI) / 2, share: 0.05, sector: 'down', label: '下' },
  { rho: 0.92, phi: 0, share: 0.06, sector: 'right', label: '右外' },
  { rho: 0.92, phi: Math.PI / 2, share: 0.06, sector: 'up', label: '上外' },
  { rho: 0.92, phi: Math.PI, share: 0.06, sector: 'left', label: '左外' },
  { rho: 0.92, phi: (3 * Math.PI) / 2, share: 0.06, sector: 'down', label: '下外' }
];

export function roughTable(roughness) {
  const r = parseRoughness(roughness);
  if (r === 0) {
    return [{ rho: 0, phi: 0, delta: 0, deltaDeg: 0, share: 1, sector: 'ideal', label: '理想反射' }];
  }
  const thetaMax = r * ROUGH_MAX_ANGLE;
  return DOMAIN_TABLE.map(d => ({
    ...d,
    delta: d.rho * thetaMax,
    deltaDeg: d.rho * r * ROUGH_MAX_ANGLE_DEG
  }));
}

// 方位角最短夹角，结果在 [0, π]。
export function azimuthDistance(a, b) {
  const d = Math.abs(a - b) % (2 * Math.PI);
  return d > Math.PI ? 2 * Math.PI - d : d;
}

// 核心区（δ < 0.2 θmax）内的线性份额合计。
export function innerShare(table) {
  return table.filter(d => d.rho < INNER_RHO - 1e-12).reduce((sum, d) => sum + d.share, 0);
}

// 外环带内、围绕指定局部方位（phiAxis）±15° 窗的份额合计。
export function sectorWindowShare(table, phiAxis) {
  return table
    .filter(d => d.rho >= OUTER_RHO_MIN - 1e-12 && d.rho <= 1 + 1e-12)
    .reduce((sum, d) => sum + (azimuthDistance(d.phi, phiAxis) <= AZIMUTH_WINDOW + 1e-12 ? d.share : 0), 0);
}

function tangentAxis(axis, around) {
  const projected = sub(axis, scale(around, dot(axis, around)));
  const length = Math.hypot(...projected);
  if (length > 1e-10) return scale(projected, 1 / length);
  // 退化（理想方向与局部轴近乎平行）时改用任意正交切轴，保持确定性。
  const helper = Math.abs(around[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  return unit(cross(around, helper));
}

// 由一次镜面命中展开全部粗糙反射方向。
// 每个样本带 share（线性份额）与 valid（是否仍在镜片正面半球）。
// 偏进镜背或沿镜面（dot <= 0）的样本 valid=false，评估时份额记零且不重新归一化。
export function roughSamples(ray, hit) {
  const roughness = hit.object.roughness ?? 0;
  const table = roughTable(roughness);
  const ideal = reflected(ray, hit);
  if (roughness === 0) {
    return [{
      origin: ideal.origin, direction: ideal.direction,
      share: 1, delta: 0, deltaDeg: 0, phi: 0, sector: 'ideal', label: '理想反射',
      valid: true, frontDot: dot(ideal.direction, hit.normal)
    }];
  }
  const r0 = ideal.direction;
  const axisRight = tangentAxis(hit.object.right, r0);
  const axisUp = tangentAxis(hit.object.up, r0);
  const origin = ideal.origin; // 与原反射相同的略移出射起点，防止同片自命中
  return table.map(d => {
    const lateral = add(scale(axisRight, Math.cos(d.phi)), scale(axisUp, Math.sin(d.phi)));
    const direction = unit(add(scale(r0, Math.cos(d.delta)), scale(lateral, Math.sin(d.delta))));
    const frontDot = dot(direction, hit.normal);
    return {
      origin, direction, share: d.share,
      delta: d.delta, deltaDeg: d.deltaDeg, phi: d.phi,
      sector: d.sector, label: d.label,
      valid: frontDot > 0, frontDot
    };
  });
}
