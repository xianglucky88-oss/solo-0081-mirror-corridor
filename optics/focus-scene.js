import { unit, sub, dot, scale } from './vector.js';
import { camera } from './camera.js';
import { basis } from './basis.js';

/**
 * 锁焦验收样景（镜廊的小型化编排）：
 *
 *   眼点 E=[0,1,4]，光轴沿 -z，中心像素针孔射线即光轴。
 *   展牌 P 位于链末端；中央视线依次经过两面【不共面】的有限镜：
 *     E → 镜一 H1=[0,1,2]（法线朝 +x/+z 倾斜）
 *       → 镜二 H2≈[2,1.22,1.11]（法线朝 -x/-z，朝向与镜一明显不同）
 *       → 展牌 P≈[0.24,0.42,-1.44]
 *   镜前窄挡板位于 z=3，只盖住孔径的一条偏置条带，中央光线从挡板旁越过；
 *   镜二的有限边缘再漏掉孔径的另一部分（漏射光线落入背景）。
 *
 * 所有几何参数都可通过 overrides 调整，便于“挪动挡板/镜缘后重新判断”的验收。
 */

/** 由入射方向与期望反射方向反推镜片正面法线（保证 d·n<0，即现有镜前约定）。 */
export function mirrorNormal(inDirection, outDirection) {
  let n = unit(sub(inDirection, outDirection));
  if (dot(inDirection, n) > 0) n = scale(n, -1);
  return n;
}

const d0 = [0, 0, -1];
const d1 = unit([0.91, 0.10, -0.40]);
const d2 = unit([-0.55, -0.25, -0.80]);
const E = [0, 1.0, 4.0];
const H1 = [0, 1.0, 2.0];
const TAU1 = 2.2;
const H2 = H1.map((x, i) => x + d1[i] * TAU1);
const TAU2 = 3.2;
const P = H2.map((x, i) => x + d2[i] * TAU2);
const n1 = mirrorNormal(d0, d1);
const n2 = mirrorNormal(d1, d2);

export const FOCUS_CAMERA = camera(E, [E[0], E[1], E[2] - 1], 47);
export const FOCUS_POINT = P;
export const FOCUS_MIRROR_IDS = ['镜一', '镜二'];
export const FOCUS_PANEL_ID = '展牌';
export const DEFAULT_APERTURE = 0.9;

export function focusGalleryLayout(overrides = {}) {
  const o = overrides ?? {};
  const baffle = {
    id: '窄挡板', kind: 'panel',
    center: o.baffleCenter ?? [0, 1.16, 3.0],
    normal: [0, 0, 1], up: [0, 1, 0],
    width: o.baffleWidth ?? 1.1, height: o.baffleHeight ?? 0.14,
    color: o.baffleColor ?? [0.10, 0.09, 0.13]
  };
  const mirror1 = {
    id: '镜一', kind: 'mirror',
    center: o.mirror1Center ?? [...H1],
    normal: o.mirror1Normal ?? n1.map(x => Number(x.toFixed(10))),
    up: [0, 1, 0],
    width: o.mirror1Width ?? 1.7, height: o.mirror1Height ?? 1.7,
    color: [0.91, 0.98, 1.0], reflectance: 0.92
  };
  const m2Axes = basis(n2, [0, 1, 0]);
  // mirror2Shift：沿镜二自身右轴在镜平面内平移镜片（只动镜缘覆盖，不动反射平面）。
  const m2Shift = o.mirror2Shift ?? 0.1;
  const m2Center = o.mirror2Center
    ?? H2.map((x, i) => x + m2Axes.right[i] * m2Shift);
  const mirror2 = {
    id: '镜二', kind: 'mirror',
    center: m2Center,
    normal: o.mirror2Normal ?? n2.map(x => Number(x.toFixed(10))),
    up: [0, 1, 0],
    width: o.mirror2Width ?? 0.5, height: o.mirror2Height ?? 1.5,
    color: [0.97, 0.91, 1.0], reflectance: 0.9
  };
  const label = {
    id: '展牌', kind: 'panel',
    center: o.labelCenter ?? [...P],
    normal: [0, 0, 1], up: [0, 1, 0],
    width: o.labelWidth ?? 0.95, height: o.labelHeight ?? 0.5,
    color: [0.96, 0.87, 0.58], checker: o.labelChecker ?? 0.22
  };
  return {
    sky: o.sky ?? [0.045, 0.06, 0.10],
    light: o.light ?? [-2.5, 5.0, 3.5],
    objects: [mirror1, mirror2, label, baffle]
  };
}

export function focusGallerySelection(overrides = {}) {
  const layout = focusGalleryLayout(overrides);
  const label = layout.objects.find(o => o.id === FOCUS_PANEL_ID);
  return {
    panelId: FOCUS_PANEL_ID,
    point: overrides.labelPoint ?? [...label.center],
    mirrors: [...FOCUS_MIRROR_IDS]
  };
}

/** 构造完整可运行的样景包：{ input, camera, selection, aperture, centerPixel }。 */
export function createFocusGallery(overrides = {}) {
  const input = focusGalleryLayout(overrides);
  const camera = overrides.camera ?? FOCUS_CAMERA;
  const selection = focusGallerySelection(overrides);
  return {
    input,
    camera,
    selection,
    aperture: overrides.aperture ?? DEFAULT_APERTURE,
    width: overrides.width ?? 99,
    height: overrides.height ?? 67,
    depth: overrides.depth ?? 4,
    centerPixel: [Math.floor((overrides.width ?? 99) / 2), Math.floor((overrides.height ?? 67) / 2)]
  };
}
