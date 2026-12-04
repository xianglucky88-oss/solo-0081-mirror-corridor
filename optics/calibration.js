import { camera } from './camera.js';
import { roughTable } from './rough.js';
import { unit } from './vector.js';

// 三套核对 rig：
//  A. 正对单面粗糙镜 + 校准挡片（中心与上/下/左/右方位靶区）
//  B. 两面相向粗糙镜 + 近处只截住部分返回光的黑挡片
//  C. 斜路擦过镜缘（含边缘规则、无效方向、反射次数下调）

const ZONE_COLORS = {
  center: [0.95, 0.92, 0.78],
  right: [1.0, 0.28, 0.24],
  up: [0.32, 1.0, 0.45],
  left: [0.32, 0.52, 1.0],
  down: [0.30, 0.92, 0.95]
};

function zonePanel(id, center, width, height, color) {
  return { id, kind: 'panel', center, normal: [0, 0, -1], up: [0, 1, 0], width, height, color };
}

// ---------- Rig A：正对单镜校准挡片 ----------
export function singleCalibrationScene(roughness = 1) {
  const r = roughness;
  const table = roughTable(r);
  const boardZ = 8;            // 挡片板位于镜前 +Z 侧、相机身后
  const patchZ = boardZ - 0.1; // 靶区贴片略靠镜，避免共面
  const outer = table.find(d => d.sector === 'right' && d.rho >= 0.8);
  const mid = table.find(d => d.sector === 'right' && d.rho < 0.8 && d.rho > 0);
  const outerR = patchZ * Math.tan(outer.delta);
  const midR = patchZ * Math.tan(mid.delta);
  const patch = 0.56;
  const objects = [
    { id: 'cal-mirror', kind: 'mirror', center: [0, 0, 0], normal: [0, 0, 1], up: [0, 1, 0],
      width: 4, height: 4, color: [1, 1, 1], reflectance: 1, roughness: r },
    { id: 'cal-board', kind: 'panel', center: [0, 0, boardZ], normal: [0, 0, -1], up: [0, 1, 0],
      width: 3.6, height: 3.6, color: [0.028, 0.03, 0.045] },
    zonePanel('cal-zone-center', [0, 0, patchZ], 1.05, 1.05, ZONE_COLORS.center),
    zonePanel('cal-zone-right', [outerR, 0, patchZ], patch, patch, ZONE_COLORS.right),
    zonePanel('cal-zone-left', [-outerR, 0, patchZ], patch, patch, ZONE_COLORS.left),
    zonePanel('cal-zone-up', [0, outerR, patchZ], patch, patch, ZONE_COLORS.up),
    zonePanel('cal-zone-down', [0, -outerR, patchZ], patch, patch, ZONE_COLORS.down)
  ];
  return {
    input: { sky: [0.015, 0.02, 0.035], light: [2.5, 4.2, 7.6], objects },
    camera: camera([0, 0, 6], [0, 0, 0], 40),
    axisRay: { origin: [0, 0, 6], direction: [0, 0, -1] },
    geometry: { boardZ, patchZ, outerR, midR, patch }
  };
}

// ---------- Rig B：两面相向粗糙镜 + 局部黑挡片 ----------
export function pairMirrorScene({ stop = true, roughnessA = 0.8, roughnessB = 0.8 } = {}) {
  const objects = [
    { id: 'pair-a', kind: 'mirror', center: [0, 0, -2], normal: [0, 0, 1], up: [0, 1, 0],
      width: 3, height: 3, color: [0.96, 0.98, 1.0], reflectance: 0.9, roughness: roughnessA },
    { id: 'pair-b', kind: 'mirror', center: [0, 0, 2], normal: [0, 0, -1], up: [0, 1, 0],
      width: 3, height: 3, color: [1.0, 0.95, 0.98], reflectance: 0.9, roughness: roughnessB },
    { id: 'pair-backdrop', kind: 'panel', center: [0, 0, -5.2], normal: [0, 0, 1], up: [0, 1, 0],
      width: 14, height: 9, color: [0.12, 0.16, 0.24] },
    { id: 'pair-sidewall', kind: 'panel', center: [-4.5, 0, 0], normal: [1, 0, 0], up: [0, 1, 0],
      width: 10, height: 8, color: [0.16, 0.13, 0.2] }
  ];
  if (stop) {
    // 近处黑挡片：贴近 A 镜前表面（z=-2）的返回段上，只覆盖 B→A 返回束的一小块截面；
    // 位置避开相机主视线（z=-1.7 处 y≈0.04）与 A→B 出射束（z=-1.7 处 y≈-0.04）。
    objects.push({ id: 'black-stop', kind: 'panel', center: [0.0, -1.06, -1.7],
      normal: [0, 0, 1], up: [0, 1, 0], width: 0.5, height: 0.5, color: [0.012, 0.012, 0.016] });
  }
  return {
    input: { sky: [0.02, 0.025, 0.04], light: [0, 6, -1.7], objects },
    camera: camera([0, 0.35, 0.55], [0, 0, -2], 42),
    frame: { width: 57, height: 37, depth: 2, pixel: [28, 18] }
  };
}

// ---------- Rig C：斜路擦过镜缘 + 反射次数下调 ----------
export function edgeGrazeScene() {
  const objects = [
    { id: 'edge-mirror', kind: 'mirror', center: [0, 0, 0], normal: [0, 0, 1], up: [0, 1, 0],
      width: 2, height: 2, color: [1, 1, 1], reflectance: 1, roughness: 1 },
    // 右侧 x=3.2 的小镜：让擦缘后的中心斜路在一次反射后遇到镜面，用于预算对比。
    { id: 'edge-mirror2', kind: 'mirror', center: [3.2, 0.2, 0.15], normal: [-1, 0, 0], up: [0, 1, 0],
      width: 1.2, height: 1.2, color: [0.8, 0.9, 1.0], reflectance: 0.9, roughness: 0 },
    // 侧上方小靶板：接收局部“上”方位的外偏分支。
    { id: 'edge-target-up', kind: 'panel', center: [2.55, 0.66, 0.12], normal: [-1, 0, 0], up: [0, 1, 0],
      width: 0.42, height: 0.42, color: [0.95, 0.55, 0.15] },
    // 远端背景板：继续反射后的最终去向之一。
    { id: 'edge-backdrop', kind: 'panel', center: [-4, 0.2, 0.3], normal: [1, 0, 0], up: [0, 1, 0],
      width: 8, height: 6, color: [0.16, 0.2, 0.28] }
  ];
  // 从镜外浅角度射入，在右缘内侧（u≈0.99/半宽1）穿过镜片平面。
  const origin = [-3, 0.2, 0.15];
  const aim = [0.99, 0.2, 0];
  const direction = unit([aim[0] - origin[0], aim[1] - origin[1], aim[2] - origin[2]]);
  return {
    input: { sky: [0.02, 0.025, 0.04], light: [2, 5, 3], objects },
    ray: { origin, direction },
    edgeProbe: { insideAim: [0.99, 0.2, 0], outsideAim: [1.06, 0.2, 0] }
  };
}
