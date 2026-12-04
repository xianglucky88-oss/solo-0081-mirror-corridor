/**
 * 有限孔径相机 + 镜路锁焦 —— 验收脚本（零依赖，Node >=20）。
 *
 * 运行：node tools/verify-aperture.js  （或 npm run verify）
 *
 * 覆盖任务书的硬性条款：
 *  - 两面不共面镜锁住同一展牌；窄挡板截住部分孔径；第二面镜边缘漏过另一部分；
 *    中央光线锁焦，三部分进入同一像素；
 *  - 点查六项（线性 RGB 三通道 + 三类孔径面积份额）与整个孔径的高密度真值
 *    各相差 ≤ 0.05（本实现使用确定性分层网格，无随机失败概率）；
 *  - 沿孔径指定点可查实际光路（focus/background/other 三个代表点）；
 *  - 改变挡板与镜缘位置后，成图线性颜色与点查份额随实际覆盖变化；
 *  - 把镜挪到中央光线走不过的位置 → 报失焦；
 *  - 孔径为 0 时画面与点查完全沿用原针孔预览。
 */
import { createScene } from '../optics/scene.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { lockFocus, focalPlaneIntersection } from '../optics/focus.js';
import {
  apertureQuery, renderAperture, apertureRay, classifyTrace, traceAperturePoint
} from '../optics/aperture.js';
import { trace } from '../optics/trace.js';
import { pixelRay } from '../optics/perspective.js';
import { createFocusGallery } from '../optics/focus-scene.js';
import { camera as makeCamera } from '../optics/camera.js';
import { add, scale, sub, unit, dot } from '../optics/vector.js';

const TOL = 0.05;
const failures = [];
const reports = [];
function check(name, ok, detail = '') {
  reports.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!ok) failures.push(name);
}
const approx = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

/** 独立参考实现：按任务书字面定义构造孔径光线，N×N 均匀网格（密采当真值）。 */
function referenceAperture(scene, camera, lock, x, y, w, h, depth, aperture, N) {
  const pin = pixelRay(camera, x, y, w, h);
  const plane = focalPlaneIntersection(camera, lock.virtual, pin.direction);
  const Q = plane.point;
  const acc = [0, 0, 0];
  const counts = { focus: 0, background: 0, other: 0 };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const s = (i + 0.5) / N, t = (j + 0.5) / N;
    const A = add(add(camera.position, scale(camera.right, (s - 0.5) * aperture)),
      scale(camera.up, (t - 0.5) * aperture));
    const ray = { origin: A, direction: unit(sub(Q, A)) };
    const result = trace(scene, ray, depth, true);
    acc[0] += result.color[0]; acc[1] += result.color[1]; acc[2] += result.color[2];
    counts[classifyTrace(result, lock.selection)]++;
  }
  const n = N * N;
  return {
    linear: acc.map(c => c / n),
    fractions: { focus: counts.focus / n, background: counts.background / n, other: counts.other / n }
  };
}

function sixValues(q) {
  return [...q.linear, q.fractions.focus, q.fractions.background, q.fractions.other];
}
function sixReference(ref) {
  return [...ref.linear, ref.fractions.focus, ref.fractions.background, ref.fractions.other];
}

// ---------------------------------------------------------------------------
console.log('== 1. 锁焦样景：两面不共面镜 + 展牌 + 挡板 + 镜二边缘 ==');
const gallery = createFocusGallery({ aperture: 0.9 });
const scene = createScene(gallery.input);
const { camera, selection, width: W, height: H, depth } = gallery;
const [cx, cy] = gallery.centerPixel;

const lock = lockFocus(scene, camera, selection, depth);
check('中央光线经两面镜正面到达展牌指定点并锁焦', lock.locked === true,
  lock.locked ? `pointError=${lock.pointError.toExponential(1)}, axisDepth=${lock.axisDepth.toFixed(3)}`
    : `reason=${lock.reason}`);
check('镜路次序为 镜一→镜二→展牌',
  lock.locked && lock.chain.slice(0, 2).map(e => e.name).join('>') === '镜一>镜二'
  && lock.chain[2]?.name === '展牌',
  lock.chain?.map(e => e.name).join('>'));
const m1 = scene.objects.find(o => o.id === '镜一'), m2 = scene.objects.find(o => o.id === '镜二');
check('两面镜平面不共面（法线不平行）', Math.abs(dot(m1.forward, m2.forward)) < 0.99,
  `|n1·n2|=${Math.abs(dot(m1.forward, m2.forward)).toFixed(3)}`);

// ---------------------------------------------------------------------------
console.log('\n== 2. 同一像素的三部分孔径份额（点查六项 vs 高密度真值）==');
const queryPixels = [[cx, cy], [Math.floor(W * 0.2), Math.floor(H * 0.35)], [Math.floor(W * 0.8), Math.floor(H * 0.7)], [7, 9]];
const REF_N = 240, Q_GRID = 96;
let worst = 0;
for (const [x, y] of queryPixels) {
  const q = apertureQuery(scene, camera, lock, x, y, W, H, depth, { aperture: gallery.aperture, grid: Q_GRID });
  const ref = referenceAperture(scene, camera, lock, x, y, W, H, depth, gallery.aperture, REF_N);
  const ours = sixValues(q), truth = sixReference(ref);
  const diffs = ours.map((v, i) => Math.abs(v - truth[i]));
  worst = Math.max(worst, ...diffs);
  const labels = ['线性R', '线性G', '线性B', '份额-对焦镜路', '份额-背景', '份额-其他'];
  const detail = diffs.map((d, i) => `${labels[i]} Δ=${d.toFixed(4)}`).join('  ');
  check(`像素(${x},${y}) 六项与孔径真值各差 ≤ ${TOL}`, diffs.every(d => d <= TOL), detail);
  check(`像素(${x},${y}) 三份额之和=1`, approx(q.fractions.focus + q.fractions.background + q.fractions.other, 1, 1e-12),
    `sum=${(q.fractions.focus + q.fractions.background + q.fractions.other).toFixed(12)}`);
}
const centerQ = apertureQuery(scene, camera, lock, cx, cy, W, H, depth, { aperture: gallery.aperture, grid: Q_GRID });
check('中心像素三部分都实际进入（对焦/背景/其他份额均 > 0.05）',
  centerQ.fractions.focus > 0.05 && centerQ.fractions.background > 0.05 && centerQ.fractions.other > 0.05,
  JSON.stringify(Object.fromEntries(Object.entries(centerQ.fractions).map(([k, v]) => [k, +v.toFixed(3)]))));
check('最坏六项误差远低于 0.05（确定性分层采样，无随机概率风险）', worst <= TOL, `worst=${worst.toFixed(4)}`);

// ---------------------------------------------------------------------------
console.log('\n== 3. 沿孔径指定点追查实际光路 ==');
const pCenter = traceAperturePoint(scene, camera, lock, cx, cy, W, H, depth, gallery.aperture, 0.5, 0.5);
const pBaffle = traceAperturePoint(scene, camera, lock, cx, cy, W, H, depth, gallery.aperture, 0.5, 0.70);
const pLeak = traceAperturePoint(scene, camera, lock, cx, cy, W, H, depth, gallery.aperture, 0.95, 0.5);
check('孔径中心 (0.5,0.5) 走指定双镜路到达展牌', pCenter.category === 'focus'
  && pCenter.path.map(e => e.name).join('>') === '镜一>镜二>展牌',
  `${pCenter.category}: ${pCenter.path.map(e => e.name).join('>')}`);
check('挡板条带点 (0.5,0.70) 被窄挡板截住（其他结局，仍取挡板颜色）',
  pBaffle.category === 'other' && pBaffle.path[0]?.name === '窄挡板' && pBaffle.end === 'surface',
  `${pBaffle.category}: ${pBaffle.path.map(e => e.name).join('>')} rgb=${pBaffle.rgb.join(',')}`);
check('镜缘漏射点 (0.95,0.5) 漏过镜二边缘后落到背景',
  pLeak.category === 'background' && pLeak.path.map(e => e.name).join('>') === '镜一' && pLeak.end === 'sky',
  `${pLeak.category}: ${pLeak.path.map(e => e.name).join('>')} end=${pLeak.end}`);
check('点查对象提供 tracePoint(s,t) 闭包且结果一致',
  centerQ.tracePoint(0.5, 0.7).path[0]?.name === '窄挡板');

// ---------------------------------------------------------------------------
console.log('\n== 4. 改变挡板与镜缘位置 → 成图与点查随实际覆盖变化 ==');
// 4a. 挡板加宽（仍让中央光线从板旁越过）：孔径覆盖面积改变 → 份额与成图颜色强变化。
const movedBaffle = createFocusGallery({ baffleCenter: [0, 1.18, 3.0], baffleHeight: 0.26 });
const sceneB = createScene(movedBaffle.input);
const lockB = lockFocus(sceneB, movedBaffle.camera, movedBaffle.selection, depth);
check('加宽挡板后中央光线仍可锁焦', lockB.locked, lockB.reason ?? `pointError=${lockB.pointError}`);
const qB = apertureQuery(sceneB, movedBaffle.camera, lockB, cx, cy, W, H, depth, { aperture: 0.9, grid: Q_GRID });
// 4b. 挡板纯平移到孔径另一侧：总面积相近，但覆盖地图与指定点光路必须随位置改变。
const slidBaffle = createFocusGallery({ baffleCenter: [0, 0.90, 3.0] });
const sceneS = createScene(slidBaffle.input);
const lockS = lockFocus(sceneS, slidBaffle.camera, slidBaffle.selection, depth);
const qS = apertureQuery(sceneS, slidBaffle.camera, lockS, cx, cy, W, H, depth, { aperture: 0.9, grid: Q_GRID });
let labelMismatch = 0;
for (let k = 0; k < centerQ.labels.length; k++) if (centerQ.labels[k] !== qS.labels[k]) labelMismatch++;
const movedPointOld = centerQ.tracePoint(0.5, 0.70);
const movedPointNew = qS.tracePoint(0.5, 0.70);
// 4c. 镜二镜缘平移收窄：漏射条带改变。
const movedEdge = createFocusGallery({ mirror2Shift: 0.18, mirror2Width: 0.46 });
const sceneE = createScene(movedEdge.input);
const lockE = lockFocus(sceneE, movedEdge.camera, movedEdge.selection, depth);
const qE = apertureQuery(sceneE, movedEdge.camera, lockE, cx, cy, W, H, depth, { aperture: 0.9, grid: Q_GRID });
const fracDelta = (a, b) => Math.max(...['focus', 'background', 'other'].map(k => Math.abs(a.fractions[k] - b.fractions[k])));
check('挡板加宽后份额发生实质变化', lockB.locked && fracDelta(centerQ, qB) > 0.05,
  `Δfrac max=${fracDelta(centerQ, qB).toFixed(4)}; 新份额=${JSON.stringify(Object.fromEntries(Object.entries(qB.fractions).map(([k, v]) => [k, +v.toFixed(3)])))}`);
check('挡板平移后孔径覆盖地图逐格变化（>8% 样本分类改变）',
  lockS.locked && labelMismatch / centerQ.labels.length > 0.08,
  `labelMismatch=${labelMismatch}/${centerQ.labels.length} (${(100 * labelMismatch / centerQ.labels.length).toFixed(1)}%)`);
check('挡板平移后同一孔径点 (0.5,0.70) 的实际光路随之改变',
  movedPointOld.category === 'other' && movedPointNew.category === 'focus',
  `旧=${movedPointOld.category}(${movedPointOld.path.map(e => e.name).join('>')}) 新=${movedPointNew.category}(${movedPointNew.path.map(e => e.name).join('>')})`);
check('移动镜二镜缘后份额发生实质变化', lockE.locked && fracDelta(centerQ, qE) > 0.05,
  `Δfrac max=${fracDelta(centerQ, qE).toFixed(4)}; 新份额=${JSON.stringify(Object.fromEntries(Object.entries(qE.fractions).map(([k, v]) => [k, +v.toFixed(3)])))}`);
const frameDefault = renderAperture(scene, camera, W, H, depth, { aperture: 0.9, lock, grid: 6 });
const frameB = renderAperture(sceneB, camera, W, H, depth, { aperture: 0.9, lock: lockB, grid: 6 });
const li = (cy * W + cx) * 3;
const colorShiftB = Math.hypot(frameDefault.linear[li] - frameB.linear[li],
  frameDefault.linear[li + 1] - frameB.linear[li + 1], frameDefault.linear[li + 2] - frameB.linear[li + 2]);
const frameE = renderAperture(sceneE, camera, W, H, depth, { aperture: 0.9, lock: lockE, grid: 6 });
const colorShiftE = Math.hypot(frameDefault.linear[li] - frameE.linear[li],
  frameDefault.linear[li + 1] - frameE.linear[li + 1], frameDefault.linear[li + 2] - frameE.linear[li + 2]);
check('挡板加宽后中心像素成图线性颜色改变', colorShiftB > 0.01, `Δlinear=${colorShiftB.toFixed(4)}`);
check('移动镜缘后中心像素成图线性颜色改变', colorShiftE > 0.01, `Δlinear=${colorShiftE.toFixed(4)}`);
// 线性平均后再做显示变换：与逐样本编码再平均不同（抽查一个通道确认走的是平均后编码）。
check('成图字节由平均线性值经原显示变换得到',
  frameDefault.pixels[(cy * W + cx) * 4] === Math.round((() => {
    const v = Math.max(0, Math.min(1, frameDefault.linear[li]));
    return (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) * 255;
  })()));

// ---------------------------------------------------------------------------
console.log('\n== 5. 把镜挪到中央光线走不过的位置 → 报失焦 ==');
const broken = createFocusGallery({ mirror2Shift: 3.0 });
const sceneX = createScene(broken.input);
const lockX = lockFocus(sceneX, broken.camera, broken.selection, depth);
check('镜二平移到中央视线落不到片内时 lockFocus 判失焦', lockX.locked === false, `reason=${lockX.reason}`);
const fallbackFrame = renderAperture(sceneX, broken.camera, W, H, depth, { aperture: 0.9, lock: lockX, grid: 6 });
const pinFrameX = render(sceneX, broken.camera, W, H, depth);
check('失焦时成图回退原针孔预览',
  fallbackFrame === pinFrameX || Buffer.from(fallbackFrame.pixels).equals(Buffer.from(pinFrameX.pixels)));
let queryThrew = false;
try { apertureQuery(sceneX, broken.camera, lockX, cx, cy, W, H, depth, {}); } catch { queryThrew = true; }
check('失焦状态下孔径点查拒绝（要求先重新锁焦）', queryThrew);

// 换机位后重新判断：纯函数每次按当前相机几何重判，不沿用旧锁。
const camSide = makeCamera([3.2, 1.6, 3.4], [0, 1, -2], 47);
const lockCamSide = lockFocus(scene, camSide, selection, depth);
check('侧向换机位后原镜路不再成立 → 重新判为失焦', lockCamSide.locked === false,
  `locked=${lockCamSide.locked} reason=${lockCamSide.reason}`);
const camAlong = makeCamera([0, 1, 3.1], [0, 1, -2], 47);
const lockCamAlong = lockFocus(scene, camAlong, selection, depth);
check('沿中央视线平移机位时锁焦仍成立（随几何实时重判）', lockCamAlong.locked === true,
  lockCamAlong.locked ? `pointError=${lockCamAlong.pointError.toExponential(1)}` : `reason=${lockCamAlong.reason}`);

// ---------------------------------------------------------------------------
console.log('\n== 6. 孔径为 0：画面与点查沿用原针孔预览 ==');
const zeroFrame = renderAperture(scene, camera, W, H, depth, { aperture: 0, lock, grid: 64 });
const pinFrame = render(scene, camera, W, H, depth);
check('aperture=0 成图与原 render 逐字节相同',
  Buffer.from(zeroFrame.pixels).equals(Buffer.from(pinFrame.pixels)));
const ins = inspect(scene, camera, pinFrame, cx, cy);
const q0 = apertureQuery(scene, camera, lock, cx, cy, W, H, depth, { aperture: 0 });
check('aperture=0 点查线性颜色等于原 inspect 线性颜色',
  q0.linear.every((v, i) => approx(v, ins.color[i], 1e-12)),
  `query=${q0.linear.map(x => x.toFixed(6))} inspect=${ins.color.map(x => x.toFixed(6))}`);
const centerCat = classifyTrace(ins, selection);
check('aperture=0 三份额为中心针孔射线的唯一结局（和为 1）',
  (centerCat === 'focus' ? q0.fractions.focus === 1 : q0.fractions[centerCat] === 1)
  && q0.samples === 1, `category=${centerCat} fractions=${JSON.stringify(q0.fractions)}`);
// 零孔径光线几何必须就是原像素针孔射线。
const zray = apertureRay(camera, lock, cx, cy, W, H, 0, 0.5, 0.5);
check('aperture=0 中心孔径光线起点为原眼点、方向与针孔射线一致',
  approx(zray.origin[0], camera.position[0]) && approx(dot(zray.direction, ins.ray.direction), 1, 1e-12));

// ---------------------------------------------------------------------------
console.log('\n== 7. 回归：空镜路（直看）锁焦 ==');
const directInput = {
  sky: [0.05, 0.08, 0.12], light: [-1, 4, 2.8],
  objects: [
    { id: '直展牌', kind: 'panel', center: [0, 0.4, -2.5], normal: [0, 0, 1], up: [0, 1, 0], width: 1.2, height: 0.7, color: [0.8, 0.9, 0.7] }
  ]
};
const sceneD = createScene(directInput);
const camD = makeCamera([0, 0.6, 3], [0, 0.4, -2.5], 47);
const selD = { panelId: '直展牌', point: [0, 0.4, -2.5], mirrors: [] };
const lockD = lockFocus(sceneD, camD, selD, 4);
check('空镜路直看：眼点→平板中心锁焦', lockD.locked, lockD.reason);
const qD = apertureQuery(sceneD, camD, lockD, 49, 33, 99, 67, 4, { aperture: 0.6, grid: 32 });
const refD = referenceAperture(sceneD, camD, lockD, 49, 33, 99, 67, 4, 0.6, 160);
check('直看像素六项同样满足 0.05 容差',
  sixValues(qD).every((v, i) => Math.abs(v - sixReference(refD)[i]) <= TOL),
  `fractions=${JSON.stringify(qD.fractions)}`);

// ---------------------------------------------------------------------------
console.log('\n== 报告 ==');
console.log(JSON.stringify({
  total: reports.length, passed: reports.length - failures.length, failed: failures.length,
  worstSixError: Number(worst.toFixed(6)),
  centerPixelFractions: centerQ.fractions,
  failures
}, null, 2));
if (failures.length) { console.error(`\n验收失败：${failures.length} 项`); process.exit(1); }
console.log('\n全部验收条款通过。');
