// 背面镀层核对场景与矩阵：
//   M1 原矩形镜位于 x=0，声明法线 +X 为正面；灯 L 在 +X 正面一侧。
//   展牌 P 放在“灯 → M1 交点 m”延长到背面一侧的直线上；核对相机 Cb 在
//   M1 的 -X 背面、近乎正对镜背，同时斜向能看到展牌受光面。
//   M2 叠在灯段内、与 M1 不同距离；M3 与 M1 完全同距但对象顺序更靠后。
//   最后把 M2 挪到灯的另一侧（灯段之外）。
import { createScene } from '../optics/scene.js';
import { camera } from '../optics/camera.js';
import { trace } from '../optics/trace.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { allHits } from '../optics/nearest.js';
import { pixelRay } from '../optics/perspective.js';
import { unit, add, sub } from '../optics/vector.js';
import { EPSILON } from '../optics/ray.js';

export const WIDTH = 480;
export const HEIGHT = 300;
export const FOV = 76;

// 从背面看 M1 的核对机位（M1 的 -X 侧，入射角约 16°，接近正对镜背）。
export const BACK_CAMERA_POSITION = [-4.6, 1.05, 1.35];
export const BACK_CAMERA_TARGET = [-1.35, 0.15, -0.17];

export const LIGHT = [3.2, 1.5, 0.9];
// 灯段 L→P 与 M1 平面 x=0 的交点，取 M1 的中心（矩形内部）。
export const CROSSING = [0, 0.55, 0.15];
const PANEL_EXTEND = 0.85; // 从 m 沿 m→L 反方向延伸到背面侧
export const PANEL_CENTER = CROSSING.map((v, i) => v + PANEL_EXTEND * (v - LIGHT[i]));

// 展牌法线取“朝向相机”与“朝向灯”的角平分方向：
// 相机射线命中展牌正面，且漫射 N·L 为强正值，画面里能直接看到穿镜后的亮度。
const toCamera = unit(sub(BACK_CAMERA_POSITION, PANEL_CENTER));
const toLight = unit(sub(LIGHT, PANEL_CENTER));
export const PANEL_NORMAL = unit(add(toCamera, toLight));

const M1 = {
  id: '背镜A', kind: 'mirror',
  center: CROSSING, normal: [1, 0, 0], up: [0, 1, 0],
  width: 3.4, height: 2.6,
  color: [0.93, 0.97, 1.0], reflectance: 0.88,
  backCoating: true,
  frontTransmission: 0.5,   // 灯从正面入射 M1 → 取正面比例
  backTransmission: 0.3      // 背面比例（本矩阵灯段不走这一侧）
};

const PANEL = {
  id: '展牌', kind: 'panel',
  center: PANEL_CENTER, normal: PANEL_NORMAL, up: [0, 1, 0],
  width: 2.0, height: 1.3, color: [0.86, 0.76, 0.58]
};

// r 为从展牌指向灯的线段参数（0=展牌，1=灯）。
function pointOnSegment(r) {
  const d = sub(LIGHT, PANEL_CENTER);
  return PANEL_CENTER.map((x, i) => x + r * d[i]);
}

const R_M1 = (CROSSING[0] - PANEL_CENTER[0]) / (LIGHT[0] - PANEL_CENTER[0]);
const R_M2 = 0.72;                                                          // 与 M1 不同距离
const M2_AT = pointOnSegment(R_M2);
const M2_BEHIND_LIGHT = LIGHT.map((x, i) => x + 0.5 * (LIGHT[i] - CROSSING[i]));

const M2 = {
  id: '叠镀B', kind: 'mirror',
  center: M2_AT, normal: [1, 0, 0], up: [0, 1, 0],
  width: 1.8, height: 1.8,
  color: [0.8, 0.95, 0.9], reflectance: 0.8,
  backCoating: true,
  frontTransmission: 0.6,
  backTransmission: 0.4
};

// 与 M1 完全同距（同一平面、同一交点），但在对象数组中排序更后；比例刻意取不同值。
const M3 = {
  id: '同距镜C', kind: 'mirror',
  center: [...CROSSING], normal: [1, 0, 0], up: [0, 1, 0],
  width: 0.8, height: 0.8,
  color: [1.0, 0.85, 0.7], reflectance: 0.9,
  backCoating: true,
  frontTransmission: 0.11,
  backTransmission: 0.22
};

const M2_MOVED = { ...M2, center: M2_BEHIND_LIGHT };
// 对照用：M1 正面不透光（比例缺省 0），其余与基础画面相同。
const M1_OPAQUE_FRONT = { ...M1, frontTransmission: 0 };

export function baseSceneInput() {
  return { sky: [0.055, 0.09, 0.14], light: LIGHT, objects: [M1, PANEL] };
}
export function opaqueFrontSceneInput() {
  return { sky: [0.055, 0.09, 0.14], light: LIGHT, objects: [M1_OPAQUE_FRONT, PANEL] };
}
export function stackedSceneInput() {
  return { sky: [0.055, 0.09, 0.14], light: LIGHT, objects: [M1, PANEL, M2, M3] };
}
export function movedSceneInput() {
  return { sky: [0.055, 0.09, 0.14], light: LIGHT, objects: [M1, PANEL, M2_MOVED, M3] };
}

export function backCamera() {
  return camera(BACK_CAMERA_POSITION, BACK_CAMERA_TARGET, FOV);
}

// 沿“核对机位 → 展牌中心”的确定观察射线，命中展牌并返回完整点查结果。
export function panelProbe(sceneInput, depth = 4) {
  const scene = createScene(sceneInput);
  const ray = { origin: [...BACK_CAMERA_POSITION], direction: unit(sub(PANEL_CENTER, BACK_CAMERA_POSITION)) };
  const result = trace(scene, ray, depth, true);
  return { scene, ray, result };
}

// 沿 M1 中心的观察射线（从背面看），用于核对背面命中面与零反射余色。
export function mirrorBackProbe(sceneInput, depth = 0) {
  const scene = createScene(sceneInput);
  const ray = { origin: [...BACK_CAMERA_POSITION], direction: unit(sub(CROSSING, BACK_CAMERA_POSITION)) };
  const result = trace(scene, ray, depth, true);
  return { scene, ray, result };
}

// 复现 shadow 灯段射线，返回段内全部命中，供同距/排序核对。
export function segmentHitsForPanel(probe) {
  const hit = probe.result.path[0];
  const difference = sub(probe.scene.light, hit.point);
  const distance = Math.hypot(...difference);
  const direction = unit(difference);
  const origin = hit.point.map((x, i) => x + hit.normal[i] * EPSILON * 4);
  return {
    distance,
    direction,
    hits: allHits({ origin, direction }, probe.scene, distance - EPSILON)
  };
}

export function renderScene(sceneInput, depth) {
  return render(createScene(sceneInput), backCamera(), WIDTH, HEIGHT, depth);
}

// 在整帧里粗扫，找到第一个命中指定对象 id（并满足可选谓词）的像素坐标。
export function locatePixel(frame, sceneInput, objectId, depth, want) {
  const scene = createScene(sceneInput);
  const cam = backCamera();
  const step = 2;
  for (let y = 0; y < frame.height; y += step) {
    for (let x = 0; x < frame.width; x += step) {
      const ray = pixelRay(cam, x, y, frame.width, frame.height);
      const result = trace(scene, ray, depth, true);
      if (result.path[0]?.name === objectId && (!want || want({ x, y, result }))) return { x, y, result };
    }
  }
  return null;
}

export function inspectPixel(sceneInput, frame, x, y) {
  return inspect(createScene(sceneInput), backCamera(), frame, x, y);
}

export const FIXTURE = { M1, M2, M3, M2_MOVED, M1_OPAQUE_FRONT, PANEL, R_M1, R_M2, M2_AT, M2_BEHIND_LIGHT, PANEL_NORMAL };
