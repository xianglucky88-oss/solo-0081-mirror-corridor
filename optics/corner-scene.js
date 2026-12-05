import { add, scale, unit } from './vector.js';
import { axesFromOpening, planCornerPath, toWorld } from './corner.js';

// 同一个带标记的斜置空心回归反射器：
// 公共角点 C + 三根正交单位方向 axes + 同一边长 side 定位；三张异色镀层三角镜片；
// 场景中同时布置三次反射回程标记、提前离腔侧后标记，以及只挡回程方向的遮片。
export const RIG = {
  id: '斜置回归器',
  corner: [0.05, 0.1, -0.15],
  side: 1.5,
  openingNormal: [0.40, 0.22, 0.90],
  rollDeg: 16,
  baffleId: '返回遮片',
  returnMarkerId: '回归标记',
  sideMarkerId: '侧后标记'
};

// 载入回归器样景时给页面相机的推荐取景（与默认样景机位不同，能看到三次反射回程遮片）
export const cornerView = { azimuth: 20, elevation: 1.6, fov: 55, depth: 4 };

const axes = axesFromOpening(RIG.openingNormal, RIG.rollDeg);
const C = RIG.corner;
const side = RIG.side;
const worldPoint = q => toWorld({ corner: C, e: axes }, q);
const worldVector = v => unit([0, 1, 2].map(i => axes[0][i] * v[0] + axes[1][i] * v[1] + axes[2][i] * v[2]));

// 三次反射设计路径（入口/方向在局部坐标中选定，规划器给出真实次序与出口）
const threeEntry = [0.14 * side, 0.70 * side, 0.16 * side];
const threeDirLocal = unit([-0.66, -0.66, -0.32]);
const threePlan = planCornerPath(side, threeEntry, threeDirLocal);
const threeExitLocal = threePlan.events.at(-1).pointLocal;
const threeOutLocal = threePlan.directionOut;
const threeDir = worldVector(threeDirLocal);          // 入射传播方向
const threeOutDir = worldVector(threeOutLocal);        // 三次反射后 ≈ -threeDir（回归）
const threeEntryWorld = worldPoint(threeEntry);
const threeExitWorld = worldPoint(threeExitLocal);
const threeRay = { origin: add(threeEntryWorld, scale(threeDir, -5)), direction: threeDir };
const baffleCenter = add(threeExitWorld, scale(threeOutDir, 1.05));
const returnMarkerCenter = add(threeExitWorld, scale(threeOutDir, 2.5));

// 提前离腔设计路径（一次反射后即从开口离开）
const earlyEntry = [0.62 * side, 0.26 * side, 0.12 * side];
const earlyDirLocal = unit([-1, -0.10, -0.06]);
const earlyPlan = planCornerPath(side, earlyEntry, earlyDirLocal);
const earlyExitLocal = earlyPlan.events.at(-1).pointLocal;
const earlyOutLocal = earlyPlan.directionOut;
const earlyDir = worldVector(earlyDirLocal);
const earlyOutDir = worldVector(earlyOutLocal);
const earlyEntryWorld = worldPoint(earlyEntry);
const earlyExitWorld = worldPoint(earlyExitLocal);
const earlyRay = { origin: add(earlyEntryWorld, scale(earlyDir, -4)), direction: earlyDir };
const sideMarkerCenter = add(earlyExitWorld, scale(earlyOutDir, 1.9));

// 内部棱角同撞路径：经开口中心直指公共角点 C
const openCenterLocal = [side / 3, side / 3, side / 3];
const openCenterWorld = worldPoint(openCenterLocal);
const openNormalWorld = unit(axes[0].map((x, i) => x + axes[1][i] + axes[2][i]));
const edgeRay = { origin: add(openCenterWorld, scale(openNormalWorld, 3)), direction: scale(openNormalWorld, -1) };

const cornerObject = {
  id: RIG.id,
  kind: 'corner',
  corner: C,
  axes,
  side,
  shellColor: [0.15, 0.13, 0.21],
  faces: [
    { color: [1.0, 0.78, 0.35], reflectance: 0.94 },  // e0 面：金
    { color: [0.35, 0.90, 1.0], reflectance: 0.92 },  // e1 面：青
    { color: [0.85, 0.45, 1.0], reflectance: 0.95 }   // e2 面：紫
  ]
};

const baffleObject = {
  id: RIG.baffleId, kind: 'panel',
  center: baffleCenter,
  normal: scale(threeOutDir, -1), // 正面朝向三次反射的回程光线
  up: [0, 1, 0],
  width: 0.62, height: 0.62,
  color: [0.20, 0.22, 0.27]
};

export const cornerStudio = {
  sky: [0.05, 0.075, 0.13],
  light: [2.6, 4.4, 3.4],
  objects: [
    cornerObject,
    { id: '展廊地板', kind: 'panel', center: [0, -1.3, 0], normal: [0, 1, 0], up: [0, 0, -1], width: 12, height: 14, color: [0.42, 0.36, 0.30], checker: 0.8 },
    { id: '背景墙', kind: 'panel', center: [0, 0.6, -3.4], normal: [0, 0, 1], up: [0, 1, 0], width: 10, height: 5, color: [0.16, 0.20, 0.30] },
    baffleObject,
    { id: RIG.returnMarkerId, kind: 'sphere', center: returnMarkerCenter, radius: 0.3, color: [1.0, 0.72, 0.16] },
    { id: RIG.sideMarkerId, kind: 'sphere', center: sideMarkerCenter, radius: 0.34, color: [0.20, 0.95, 0.75] }
  ]
};

// 供核对脚本与点选演示使用的同一份器件路径设计
export const cornerRig = {
  axes, C, side,
  rays: {
    three: {
      ray: threeRay,
      incomingDirection: threeDir,
      outgoingDirection: threeOutDir,
      expectedOrder: threePlan.events.filter(e => e.kind === 'mirror').map(e => e.face),
      mirrorCount: 3,
      entryPoint: threeEntryWorld,
      exitPoint: threeExitWorld,
      baffleCenter,
      returnMarkerCenter
    },
    early: {
      ray: earlyRay,
      outgoingDirection: earlyOutDir,
      expectedOrder: earlyPlan.events.filter(e => e.kind === 'mirror').map(e => e.face),
      mirrorCount: 1,
      exitPoint: earlyExitWorld,
      sideMarkerCenter
    },
    edge: { ray: edgeRay, target: C, entryPoint: openCenterWorld }
  }
};
