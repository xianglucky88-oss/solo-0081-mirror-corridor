// 镜廊粗糙度特性核对脚本：覆盖题面全部数值规则与三套校准 rig。
// 运行：npm run verify   （无第三方依赖，失败时退出码 1）
import { createScene } from '../optics/scene.js';
import { evaluate } from '../optics/evaluate.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { hitRectangle } from '../optics/hit-rectangle.js';
import { roughTable, innerShare, sectorWindowShare, ROUGH_MAX_ANGLE_DEG } from '../optics/rough.js';
import { singleCalibrationScene, pairMirrorScene, edgeGrazeScene } from '../optics/calibration.js';
import { scenarios } from './scenarios.js';
import { studio } from '../optics/demo.js';
import { orbit } from '../optics/orbit.js';

const results = [];
function check(name, condition, detail = '') {
  results.push({ name, pass: Boolean(condition), detail });
  if (!condition) console.error(`  ✗ ${name}${detail ? ' — ' + detail : ''}`);
}
const approx = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const sig = routes => routes.map(r => [r.id, r.end, r.terminal, r.angularWeight, ...r.contribution]);
function colorSum(routes) {
  const c = [0, 0, 0];
  for (const r of routes) for (let i = 0; i < 3; i++) c[i] += r.contribution[i];
  return c;
}

console.log('== 1. 粗糙度入参与原光面兼容 ==');
for (const bad of [-0.01, 1.0001, 2, -1, Number.NaN, '0.5', null]) {
  if (bad === null) continue; // null 合法（未填）
  let threw = false;
  try { createScene({ sky: [0, 0, 0], light: [0, 1, 0], objects: [{ id: 'm', kind: 'mirror', center: [0, 0, 0], normal: [0, 0, 1], up: [0, 1, 0], width: 2, height: 2, color: [1, 1, 1], reflectance: 1, roughness: bad }] }); }
  catch { threw = true; }
  check(`越界粗糙度 ${String(bad)} 判为无效场景`, threw);
}
{
  const base = { sky: [0.05, 0.08, 0.12], light: [0, 3, 2], objects: [
    { id: 'm', kind: 'mirror', center: [0, 0, 0], normal: [0, 0, 1], up: [0, 1, 0], width: 4, height: 4, color: [0.9, 0.95, 1], reflectance: 0.8 },
    { id: 'wall', kind: 'panel', center: [0, 0, 6], normal: [0, 0, -1], up: [0, 1, 0], width: 6, height: 6, color: [0.3, 0.4, 0.5] } ] };
  const sMissing = createScene(base);
  const zeroInput = structuredClone(base);
  zeroInput.objects.find(o => o.kind === 'mirror').roughness = 0;
  const sZero = createScene(zeroInput);
  const ray = { origin: [0, 0, 3], direction: [0, 0, -1] };
  const a = evaluate(sMissing, ray, 2);
  const b = evaluate(sZero, ray, 2);
  check('未填 roughness 与 roughness:0 同为原光面且结果一致', approx(a.color[0], b.color[0]) && a.routeCount === 1 && b.routeCount === 1,
    `routes=${a.routeCount}/${b.routeCount}`);
  check('零粗糙度走单一理想光路', a.routes[0].chain[0].scatter?.roughness === 0 && a.routes[0].angularWeight === 1);
}

console.log('== 2. 角域线性份额不变量（正对单镜） ==');
const axes = { right: 0, up: Math.PI / 2, left: Math.PI, down: 3 * Math.PI / 2 };
for (const r of [0.1, 0.25, 0.5, 0.75, 1]) {
  const t = roughTable(r);
  const thetaMaxDeg = r * ROUGH_MAX_ANGLE_DEG;
  check('最大偏转角常量为粗糙度 × 10°', ROUGH_MAX_ANGLE_DEG === 10 && approx(thetaMaxDeg, r * 10));
  check(`r=${r} 份额合计为 1`, approx(t.reduce((s, d) => s + d.share, 0), 1), t.reduce((s, d) => s + d.share, 0).toFixed(6));
  const inner = innerShare(t);
  check(`r=${r} 核心区(δ<0.2θmax)份额 ≥ 0.5`, inner >= 0.5 - 1e-12, `inner=${inner.toFixed(3)}`);
  const wins = Object.fromEntries(Object.entries(axes).map(([k, phi]) => [k, sectorWindowShare(t, phi)]));
  for (const [k, v] of Object.entries(wins)) check(`r=${r} 外环${k}方位 ±15° 窗份额 ≥ 0.05`, v >= 0.05 - 1e-12, `${k}=${v.toFixed(3)}`);
  check(`r=${r} 左右份额相同`, approx(wins.right, wins.left), `${wins.right} vs ${wins.left}`);
  check(`r=${r} 上下份额相同`, approx(wins.up, wins.down), `${wins.up} vs ${wins.down}`);
  check(`r=${r} 所有偏角不超过最大角`, t.every(d => d.deltaDeg <= thetaMaxDeg + 1e-12));
  check(`r=${r} 份额表确定性`, JSON.stringify(t) === JSON.stringify(roughTable(r)));
}

console.log('== 3. Rig A：正对单镜 + 校准挡片核对中心与四方位 ==');
{
  const rig = singleCalibrationScene(1);
  const scene = createScene(rig.input);
  const res = evaluate(scene, rig.axisRay, 1);
  const weightByTerminal = {};
  for (const rt of res.routes) weightByTerminal[rt.terminal] = (weightByTerminal[rt.terminal] ?? 0) + rt.angularWeight;
  check('RigA 展开 9 条角域光路', res.routeCount === 9, `routes=${res.routeCount}`);
  check('RigA 正对时全部方向有效、份额合计 1', approx(res.angularValid, 1) && approx(res.angularDropped, 0), `valid=${res.angularValid}`);
  check('RigA 中心挡片收到中心域 0.56', approx(weightByTerminal['cal-zone-center'], 0.56), String(weightByTerminal['cal-zone-center']));
  for (const [zone, expect] of [['cal-zone-right', 0.06], ['cal-zone-left', 0.06], ['cal-zone-up', 0.06], ['cal-zone-down', 0.06]]) {
    check(`RigA ${zone} 收到外方位域 0.06 (≥5%)`, approx(weightByTerminal[zone], expect), String(weightByTerminal[zone]));
  }
  check('RigA 中环四域 0.20 落到黑色挡片板', approx(weightByTerminal['cal-board'], 0.2), String(weightByTerminal['cal-board']));
  check('RigA 每条路都命中挡片（无漏射背景）', res.routes.every(r => r.terminal.startsWith('cal-')));
  check('RigA 路径贡献之和等于像素线性颜色', colorSum(res.routes).every((c, i) => approx(c, res.color[i], 1e-12)));
  // 画面复算与重复渲染一致性
  const W = 63, H = 39;
  const img1 = render(scene, rig.camera, W, H, 1);
  const img2 = render(scene, rig.camera, W, H, 1);
  let bytesSame = true; for (let i = 0; i < img1.pixels.length; i++) if (img1.pixels[i] !== img2.pixels[i]) { bytesSame = false; break; }
  check('RigA 同设置重复渲染逐字节一致', bytesSame);
  const insp = inspect(scene, rig.camera, img1, 31, 19);
  const bytePx = [...img1.pixels.slice((19 * W + 31) * 4, (19 * W + 31) * 4 + 4)];
  check('RigA 点查 RGB 与渲染像素一致（可复算同一画面）', insp.rgb.every((v, i) => v === bytePx[i]), `${insp.rgb} vs ${bytePx}`);
  const insp2 = inspect(scene, rig.camera, img1, 31, 19);
  check('RigA 点查重复结果一致', JSON.stringify(sig(insp.routes)) === JSON.stringify(sig(insp2.routes)));
  check('RigA 点查选中中心靶区主光路', insp.selected.terminal === 'cal-zone-center' && insp.selectedId === 0, `#${insp.selectedId} ${insp.selected.terminal}`);
}

console.log('== 4. Rig B：两面相向粗糙镜 + 局部黑挡片，损失与点查对账 ==');
{
  const rig = pairMirrorScene({ stop: true });
  const rigOpen = pairMirrorScene({ stop: false });
  const sceneS = createScene(rig.input);
  const sceneO = createScene(rigOpen.input);
  const { width: W, height: H, depth, pixel: [px, py] } = rig.frame;
  const imgS = render(sceneS, rig.camera, W, H, depth);
  const imgO = render(sceneO, rigOpen.camera, W, H, depth);
  const inspS = inspect(sceneS, rig.camera, imgS, px, py);
  const inspO = inspect(sceneO, rigOpen.camera, imgO, px, py);
  const byteS = [...imgS.pixels.slice((py * W + px) * 4, (py * W + px) * 4 + 4)];
  const byteO = [...imgO.pixels.slice((py * W + px) * 4, (py * W + px) * 4 + 4)];
  check('RigB 点查 RGB 与带挡片渲染像素一致', inspS.rgb.every((v, i) => v === byteS[i]), `${inspS.rgb} vs ${byteS}`);
  check('RigB 无挡片点查 RGB 与渲染像素一致', inspO.rgb.every((v, i) => v === byteO[i]), `${inspO.rgb} vs ${byteO}`);
  check('RigB 带挡片路径贡献账本闭合', colorSum(inspS.routes).every((c, i) => approx(c, inspS.color[i], 1e-12)));
  const stopRoutes = inspS.routes.filter(r => r.end === 'surface' && r.terminal === 'black-stop');
  check('RigB 黑挡片只截住部分返回光（1≤n<总路数）', stopRoutes.length >= 1 && stopRoutes.length < inspS.routeCount,
    `stopped=${stopRoutes.length}/${inspS.routeCount}`);
  check('RigB 被挡光路均为 bounce=2 的 B→A 返回段', stopRoutes.every(r => r.bounce === depth && r.chain.at(-1).name === 'black-stop'));
  check('RigB 黑挡片自身贡献近零（黑片漫反射）', stopRoutes.every(r => r.contribution.every(c => c < 0.002)));
  // 用点查账本中每条被挡路记录的出射射线，在无挡片场景按同一剩余预算复放，
  // 得到“若无挡片”的反事实贡献；逐路对账画面损失。
  let predicted = inspS.color.slice();
  const attributed = [0, 0, 0];
  for (const rt of stopRoutes) {
    const segRay = rt.chain.at(-1).ray;
    const replay = evaluate(sceneO, segRay, depth, { startBounce: rt.bounce });
    const cf = rt.throughput.map((w, i) => w * replay.color[i]);
    for (let i = 0; i < 3; i++) { predicted[i] += cf[i] - rt.contribution[i]; attributed[i] += cf[i] - rt.contribution[i]; }
    check(`RigB 挡路 #${rt.id} 反事实去向为镜面预算终止`, replay.end === 'limit' && replay.selected.terminal === 'pair-a', `${replay.end}:${replay.selected.terminal}`);
  }
  const residual = Math.max(...predicted.map((p, i) => Math.abs(p - inspO.color[i])));
  check('RigB 画面线性损失与点查账本完全一致（残差<1e-9）', residual < 1e-9, `residual=${residual.toExponential(2)}`);
  const delta = inspO.color.map((c, i) => c - inspS.color[i]);
  check('RigB 损失为正且可由挡片路解释', delta.every((d, i) => d > 0) && attributed.every((d, i) => approx(d, delta[i], 1e-9)),
    `Δ=${delta.map(v => v.toFixed(4)).join(',')}`);
  check('RigB 挡片使显示像素变暗（sRGB 字节）', byteO[0] > byteS[0] && byteO[1] > byteS[1] && byteO[2] > byteS[2], `${byteS.join(',')} -> ${byteO.join(',')}`);
  const again = inspect(sceneS, rig.camera, imgS, px, py);
  check('RigB 点查可重复复算同一画面与路径', JSON.stringify(sig(again.routes)) === JSON.stringify(sig(inspS.routes)) && again.rgb.join() === inspS.rgb.join());
  const imgAgain = render(sceneS, rig.camera, W, H, depth);
  let same = true; for (let i = 0; i < imgAgain.pixels.length; i++) if (imgAgain.pixels[i] !== imgS.pixels[i]) { same = false; break; }
  check('RigB 同设置重复渲染一致', same);
}

console.log('== 5. Rig C：斜路擦过镜缘 + 反射次数调低 ==');
{
  const rig = edgeGrazeScene();
  const scene = createScene(rig.input);
  const mirror = scene.objects.find(o => o.id === 'edge-mirror');
  const hit = hitRectangle(rig.ray, mirror);
  check('RigC 斜路命中镜缘内侧片内坐标', hit && Math.abs(hit.uv[0]) > 0.9 * mirror.halfWidth && Math.abs(hit.uv[0]) <= mirror.halfWidth,
    `uv=${hit?.uv.map(v => v.toFixed(3))}`);
  const op = rig.edgeProbe.outsideAim;
  const o = rig.ray.origin;
  const v = [op[0] - o[0], op[1] - o[1], op[2] - o[2]];
  const L = Math.hypot(...v);
  const outsideRay = { origin: o, direction: v.map(x => x / L) };
  check('RigC 出界一侧不接管光线（镜缘规则）', hitRectangle(outsideRay, mirror) === null);

  const d0 = evaluate(scene, rig.ray, 0);
  check('RigC 反射次数=0 时镜缘镜直接按上限镜色终止', d0.routeCount === 1 && d0.routes[0].end === 'limit' && d0.routes[0].terminal === 'edge-mirror'
    && d0.routes[0].contribution.every(c => approx(c, 0.16)), JSON.stringify(d0.routes[0]?.contribution));

  const d1 = evaluate(scene, rig.ray, 1);
  const invalid = d1.routes.filter(r => r.end === 'invalid');
  check('RigC 调低一次(深度1)展开 9 条角域路', d1.routeCount === 9, `routes=${d1.routeCount}`);
  check('RigC 存在偏进镜背的无效方向且贡献为零', invalid.length >= 1 && invalid.every(r => r.contribution.every(c => c === 0)),
    `invalid=${invalid.length} shares=${invalid.map(r => r.angularWeight.toFixed(3)).join(',')}`);
  check('RigC 无效份额合计 0.11 被扣除且其余方向未加亮', approx(d1.angularDropped, 0.11, 1e-9) && approx(d1.angularValid, 0.89, 1e-9),
    `valid=${d1.angularValid} dropped=${d1.angularDropped}`);
  check('RigC 路径账本闭合', colorSum(d1.routes).every((c, i) => approx(c, d1.color[i], 1e-12)));
  const centerRoute = d1.routes.find(r => r.chain[0]?.scatter?.sector === 'center');
  check('RigC 中心域主路在深度1到达 edge-mirror2 上限终止', centerRoute && centerRoute.end === 'limit' && centerRoute.terminal === 'edge-mirror2',
    centerRoute ? `${centerRoute.end}:${centerRoute.terminal}` : 'missing');
  // 中心路权重 0.56；M2 上限镜色 = [0.8,0.9,1]*0.16，M1 镀层 reflectance=1 无色偏。
  const expectC = [0.8 * 0.16 * 0.56, 0.9 * 0.16 * 0.56, 1 * 0.16 * 0.56];
  check('RigC 主路线性贡献可手工复算（含份额与上限镜色）', centerRoute.contribution.every((c, i) => approx(c, expectC[i], 1e-12)),
    `got=${centerRoute.contribution.map(v => v.toFixed(5))} expect=${expectC.map(v => v.toFixed(5))}`);
  const m2limit = d1.routes.filter(r => r.end === 'limit' && r.terminal === 'edge-mirror2');
  check('RigC 6 条分支在预算边界遇 M2 按上限规则终止', m2limit.length === 6, `n=${m2limit.length}`);

  const d2 = evaluate(scene, rig.ray, 2);
  const center2 = d2.routes.find(r => r.chain[0]?.scatter?.sector === 'center');
  check('RigC 预算调高一次后同一中心路继续反射并到达背景板', center2 && center2.end === 'surface' && center2.terminal === 'edge-backdrop' && center2.contribution.some(c => c > 0),
    center2 ? `${center2.end}:${center2.terminal} c=${center2.contribution.map(v => v.toFixed(3))}` : 'missing');
  check('RigC 深度1→2 终止原因按预算改变（其余角域去向可核对）',
    d1.routes.filter(r => r.terminal === 'edge-mirror2' && r.end === 'limit').length === 6 &&
    d2.routes.filter(r => r.chain.some(h => h.name === 'edge-mirror2')).every(r => r.end !== 'limit' || r.bounce !== 1));
  const d1Again = evaluate(scene, rig.ray, 1);
  check('RigC 同一斜路重复求值完全一致', JSON.stringify(sig(d1Again.routes)) === JSON.stringify(sig(d1.routes)));
  // 每条路都带完整命中顺序与去向
  check('RigC 每条光路记录命中顺序/终止原因/线性贡献', d1.routes.every(r => Array.isArray(r.chain) && r.chain.length >= 1 && r.end && Array.isArray(r.contribution)));
}

console.log('== 6. 生产场景与既有十场景回归 ==');
{
  const scene = createScene(studio);
  const camera = orbit(12, 1.2, 47);
  const imgA = render(scene, camera, 120, 80, 4);
  const imgB = render(scene, camera, 120, 80, 4);
  let same = true; for (let i = 0; i < imgA.pixels.length; i++) if (imgA.pixels[i] !== imgB.pixels[i]) { same = false; break; }
  check('内置镜廊（含一面粗糙度0.6雾镜）重复渲染一致', same);
  let scenarioOk = 0;
  for (const [name, fn] of Object.entries(scenarios)) {
    try { const out = fn(); if (out !== undefined) scenarioOk++; } catch (e) { check(`内置场景 ${name} 可运行`, false, e.message); }
  }
  check(`既有 ${Object.keys(scenarios).length} 个 demo 场景全部可运行`, scenarioOk === Object.keys(scenarios).length, `${scenarioOk}/${Object.keys(scenarios).length}`);
}

const failed = results.filter(r => !r.pass);
console.log(`\n核对完成：${results.length - failed.length}/${results.length} 项通过`);
if (failed.length) {
  console.error(`失败 ${failed.length} 项：`);
  for (const f of failed) console.error(`  - ${f.name}${f.detail ? '（' + f.detail + '）' : ''}`);
  process.exit(1);
}
console.log('全部粗糙度规则与三套校准核对通过。');
