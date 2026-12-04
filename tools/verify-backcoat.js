// 背面镀层需求的端到端核对脚本：
//   node tools/verify-backcoat.js          运行全部核对并写出画面/报告
//   npm run verify
// 任一断言失败以非零状态退出。
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createScene } from '../optics/scene.js';
import { trace } from '../optics/trace.js';
import { directLight } from '../optics/shadow.js';
import { hitRectangle } from '../optics/hit-rectangle.js';
import { toDisplay } from '../optics/color.js';
import { scenarios } from './scenarios.js';
import { encodePNG } from './png.js';
import {
  baseSceneInput, opaqueFrontSceneInput, stackedSceneInput, movedSceneInput,
  panelProbe, mirrorBackProbe, segmentHitsForPanel,
  renderScene, inspectPixel, locatePixel,
  WIDTH, HEIGHT, FOV, BACK_CAMERA_POSITION, BACK_CAMERA_TARGET, FIXTURE
} from './backcoat.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'verify-output');
await mkdir(outDir, { recursive: true });

const checks = [];
function check(name, condition, detail) {
  checks.push({ name, ok: !!condition, detail: detail ?? null });
  console.log(`${condition ? '✅' : '❌'} ${name}${detail !== undefined ? `  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
  if (!condition) process.exitCode = 1;
}
const approx = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const chainBrief = d => d.chain.map(e => ({ id: e.id, face: e.face, transmission: e.transmission, action: e.action }));

async function savePNG(name, frame) {
  await writeFile(resolve(outDir, name), encodePNG(frame.pixels, frame.width, frame.height));
}

// ---------- 1. 基础画面：背面看镜，灯从正面穿镜照亮展牌 ----------
console.log('\n[1] 基础画面：背面机位 / 正面灯 / 穿镜展牌');
const base = panelProbe(baseSceneInput(), 4);
const bd = base.result.direct;
check('展牌射线终点为漫反射表面', base.result.end === 'surface', base.result.end);
check('灯段链只有 M1 且按从灯侧认定为正面入射',
  bd.chain.length === 1 && bd.chain[0].id === '背镜A' && bd.chain[0].face === 'front',
  chainBrief(bd));
check('正面透光比例取 0.5（未取背面的 0.3）', approx(bd.transmission, 0.5), { total: bd.transmission });
check('灯段未被遮断', bd.blocked === false);
const expectedPanelColor = FIXTURE.PANEL.color.map(c => c * (0.2 + 0.8 * bd.ndotl * 0.5));
check('展牌线性色 = 底色 ×（环境 0.2 + 0.8·N·L·合计透光）',
  base.result.color.every((c, i) => approx(c, expectedPanelColor[i], 1e-12)),
  { actual: base.result.color.map(x => +x.toFixed(6)), expected: expectedPanelColor.map(x => +x.toFixed(6)), ndotl: +bd.ndotl.toFixed(6) });

const back0 = mirrorBackProbe(baseSceneInput(), 0);
check('深度 0 时从背面命中 M1 走到上限余色', back0.result.end === 'limit', back0.result.end);
check('该次观察命中面识别为背面', back0.result.face === 'back' && back0.result.path[0].face === 'back',
  { face: back0.result.face });
const expectedResidual = FIXTURE.M1.color.map(c => c * 0.16);
check('背面余色仍为同色 ×0.16', back0.result.color.every((c, i) => approx(c, expectedResidual[i], 1e-12)),
  { rgb: back0.result.rgb ?? back0.result.color.map(toDisplay) });
check('关键对照：相机碰到背面，灯段采用正面比例（侧别可相反）',
  back0.result.path[0].face === 'back' && bd.chain[0].face === 'front');

const frame4 = renderScene(baseSceneInput(), 4);
const frame0 = renderScene(baseSceneInput(), 0);
await savePNG('01-back-view-depth4.png', frame4);
await savePNG('02-back-view-depth0.png', frame0);
check('基础画面已写出 PNG（depth4/depth0）', true, `${WIDTH}x${HEIGHT}`);

// 成图与点查一致性：定位实际画面中的展牌像素与镜背余色像素
const panelPixel = locatePixel(frame4, baseSceneInput(), '展牌', 4, r => r.result.direct?.chain.some(e => e.id === '背镜A'));
check('画面中找到经 M1 减光的展牌像素', !!panelPixel, panelPixel ? { x: panelPixel.x, y: panelPixel.y } : null);
if (panelPixel) {
  const point = inspectPixel(baseSceneInput(), frame4, panelPixel.x, panelPixel.y);
  const i = (panelPixel.y * frame4.width + panelPixel.x) * 4;
  const frameRGB = Array.from(frame4.pixels.subarray(i, i + 3));
  check('点查 RGB 与成图像素逐通道一致', JSON.stringify(point.rgb) === JSON.stringify(frameRGB),
    { inspect: point.rgb, frame: frameRGB });
  check('点查携带同一灯段链与合计透光', point.direct?.transmission === point.direct.chain.reduce((t, e) => t * (e.transmission ?? 1), 1)
    && point.direct.chain.some(e => e.id === '背镜A' && e.face === 'front'),
    chainBrief(point.direct));
}
const mirrorPixel0 = locatePixel(frame0, baseSceneInput(), '背镜A', 0,
  r => r.result.end === 'limit' && r.result.path[0]?.face === 'back');
check('depth0 画面中找到 M1 背面余色像素', !!mirrorPixel0, mirrorPixel0 ? { x: mirrorPixel0.x, y: mirrorPixel0.y } : null);
if (mirrorPixel0) {
  const point = inspectPixel(baseSceneInput(), frame0, mirrorPixel0.x, mirrorPixel0.y);
  const i = (mirrorPixel0.y * frame0.width + mirrorPixel0.x) * 4;
  const frameRGB = Array.from(frame0.pixels.subarray(i, i + 3));
  const residualRGB = expectedResidual.map(toDisplay);
  check('镜背像素：点查=成图=余色显示值',
    JSON.stringify(point.rgb) === JSON.stringify(frameRGB) && JSON.stringify(point.rgb) === JSON.stringify(residualRGB),
    { point: point.rgb, frame: frameRGB, residual: residualRGB, face: point.path[0].face });
}

// 对照：M1 正面透光比例缺省为 0（不透光）时，同一展牌像素应只剩环境底亮 0.2。
const opaqueFrame = renderScene(opaqueFrontSceneInput(), 4);
await savePNG('06-opaque-front-compare.png', opaqueFrame);
const opaquePanel = locatePixel(opaqueFrame, opaqueFrontSceneInput(), '展牌', 4,
  r => r.result.direct?.blocked && r.result.direct.chain.some(e => e.id === '背镜A' && e.action === 'block'));
check('不透光正面对照：展牌像素的灯段被 M1 遮断', !!opaquePanel, opaquePanel ? { x: opaquePanel.x, y: opaquePanel.y } : null);
if (opaquePanel) {
  const op = inspectPixel(opaqueFrontSceneInput(), opaqueFrame, opaquePanel.x, opaquePanel.y);
  const ambientRGB = FIXTURE.PANEL.color.map(c => toDisplay(c * 0.2));
  check('不透光时展牌亮度=底色×环境底亮 0.2（与透光 0.5 的画面明显不同）',
    JSON.stringify(op.rgb) === JSON.stringify(ambientRGB) && op.direct.transmission === 0,
    { opaque: op.rgb, ambientOnly: ambientRGB, transmission: op.direct.transmission });
}

// ---------- 2. 灯段叠放不同距离镀层 + 同距后序镜 ----------
console.log('\n[2] 叠放 M2（不同距离）与 M3（与 M1 同距、排序更后）');
const stacked = panelProbe(stackedSceneInput(), 4);
const sd = stacked.result.direct;
check('有效减光链恰好是不同距离的 M1、M2（M3 同距被优先者取代）',
  sd.chain.length === 2 && sd.chain[0].id === '背镜A' && sd.chain[1].id === '叠镀B',
  chainBrief(sd));
check('两片均按灯侧正面取比例 0.5 与 0.6',
  sd.chain[0].face === 'front' && approx(sd.chain[0].transmission, 0.5)
  && sd.chain[1].face === 'front' && approx(sd.chain[1].transmission, 0.6));
check('不同距离两片共同减光：合计 0.5×0.6=0.30', approx(sd.transmission, 0.3, 1e-10), { total: sd.transmission });
check('同距且排序较后的 M3 不进入灯段链', !sd.chain.some(e => e.id === '同距镜C'));

const seg = segmentHitsForPanel(stacked);
const hM1 = seg.hits.find(h => h.object.id === '背镜A');
const hM3 = seg.hits.find(h => h.object.id === '同距镜C');
const hM2 = seg.hits.find(h => h.object.id === '叠镀B');
check('M1 与 M3 在灯段射线上距离完全相同', !!hM1 && !!hM3 && hM1.t === hM3.t,
  { tM1: hM1?.t, tM3: hM3?.t });
check('同距层中 M1 的对象顺序早于 M3（原顺序优先）', hM1.index < hM3.index, { iM1: hM1?.index, iM3: hM3?.index });
check('M2 位于更远处且仍在灯段内', !!hM2 && hM2.t > hM1.t && hM2.t < seg.distance,
  { tM2: hM2?.t, segmentLength: seg.distance });
const stackedFrame = renderScene(stackedSceneInput(), 4);
await savePNG('03-stacked-depth4.png', stackedFrame);
check('叠放画面已写出 PNG', true);

// 叠放后展牌亮度应等于 0.3 透过率对应的线性值（点查公式复核）
const stackedExpected = FIXTURE.PANEL.color.map(c => c * (0.2 + 0.8 * sd.ndotl * 0.3));
check('叠放展牌线性色对应合计透光 0.30',
  stacked.result.color.every((c, i) => approx(c, stackedExpected[i], 1e-12)),
  { rgb: stacked.result.color.map(x => +x.toFixed(6)) });

// ---------- 3. M2 挪到灯后 + 反射次数 0：展牌亮度与背面余色分别核对 ----------
console.log('\n[3] M2 移到灯后；depth=0 分别核对展牌亮度与背面余色');
const moved = panelProbe(movedSceneInput(), 4);
const md = moved.result.direct;
check('M2 在灯后即离开灯段：链只剩 M1', md.chain.length === 1 && md.chain[0].id === '背镜A', chainBrief(md));
check('合计透光恢复为 M1 的 0.5（M3 仍因同距优先被忽略）', approx(md.transmission, 0.5), { total: md.transmission });
const movedSeg = segmentHitsForPanel(moved);
check('灯段遍历中已无 M2（交点超出灯段终点）', !movedSeg.hits.some(h => h.object.id === '叠镀B'),
  { ids: movedSeg.hits.map(h => h.object.id) });

const movedFrame0 = renderScene(movedSceneInput(), 0);
const movedFrame4 = renderScene(movedSceneInput(), 4);
await savePNG('04-moved-depth0.png', movedFrame0);
await savePNG('05-moved-depth4.png', movedFrame4);

const movedPanel = locatePixel(movedFrame0, movedSceneInput(), '展牌', 0,
  r => r.result.direct?.chain.some(e => e.id === '背镜A'));
check('depth0 画面中定位到展牌像素', !!movedPanel, movedPanel ? { x: movedPanel.x, y: movedPanel.y } : null);
if (movedPanel) {
  const p0 = inspectPixel(movedSceneInput(), movedFrame0, movedPanel.x, movedPanel.y);
  const p4 = inspectPixel(movedSceneInput(), movedFrame4, movedPanel.x, movedPanel.y);
  const i0 = (movedPanel.y * movedFrame0.width + movedPanel.x) * 4;
  const i4 = (movedPanel.y * movedFrame4.width + movedPanel.x) * 4;
  const f0 = Array.from(movedFrame0.pixels.subarray(i0, i0 + 3));
  const f4 = Array.from(movedFrame4.pixels.subarray(i4, i4 + 3));
  check('展牌亮度：depth0 点查与成图一致', JSON.stringify(p0.rgb) === JSON.stringify(f0), { point: p0.rgb, frame: f0 });
  check('展牌为直射终点，depth0 与 depth4 亮度完全相同',
    JSON.stringify(f0) === JSON.stringify(f4) && JSON.stringify(p0.rgb) === JSON.stringify(p4.rgb),
    { depth0: f0, depth4: f4 });
  const movedExpected = FIXTURE.PANEL.color.map(c => c * (0.2 + 0.8 * p0.direct.ndotl * p0.direct.transmission));
  check('展牌亮度数值符合该像素灯段报告（仅 M1 减光 T=0.5）',
    p0.color.every((c, i) => approx(c, movedExpected[i], 1e-12))
      && approx(p0.direct.transmission, 0.5),
    { rgb: p0.rgb, linear: p0.color.map(x => +x.toFixed(6)), transmission: p0.direct.transmission, ndotl: +p0.direct.ndotl.toFixed(6) });
}
const movedMirror = locatePixel(movedFrame0, movedSceneInput(), '背镜A', 0,
  r => r.result.end === 'limit' && r.result.path[0]?.face === 'back');
check('depth0 画面中定位到 M1 背面余色像素', !!movedMirror, movedMirror ? { x: movedMirror.x, y: movedMirror.y } : null);
if (movedMirror) {
  const p = inspectPixel(movedSceneInput(), movedFrame0, movedMirror.x, movedMirror.y);
  const i = (movedMirror.y * movedFrame0.width + movedMirror.x) * 4;
  const f = Array.from(movedFrame0.pixels.subarray(i, i + 3));
  const residualRGB = expectedResidual.map(toDisplay);
  check('背面余色：点查=成图=0.16 镜色显示值，且侧别为 back',
    JSON.stringify(p.rgb) === JSON.stringify(f) && JSON.stringify(p.rgb) === JSON.stringify(residualRGB) && p.path[0].face === 'back',
    { rgb: p.rgb, frame: f, expected: residualRGB, face: p.path[0].face });
}

// ---------- 4. 老镜/无背镀层场景回归 ----------
console.log('\n[4] 无背镀层老镜与内置样景回归');
const raster = scenarios.raster();
check('内置样景栅格计数保持基线',
  JSON.stringify(raster.counts) === JSON.stringify({ sky: 934, surface: 4826, limit: 0, reflected: 844 }),
  raster.counts);
const limit = scenarios.limit();
check('depth0 计数保持基线（844 个上限余色像素）',
  JSON.stringify(limit.off) === JSON.stringify({ sky: 934, surface: 3982, limit: 844, reflected: 0 }),
  limit.off);
const pixel = scenarios.pixel();
check('内置中心偏下点查 RGBA 保持 [194,104,56,255]',
  JSON.stringify(pixel.rgba) === '[194,104,56,255]', pixel.rgba);

const legacyInput = {
  sky: [0.1, 0.1, 0.1], light: [-3, 0, 0],
  objects: [{ id: '老镜', kind: 'mirror', center: [0, 0, 0], normal: [1, 0, 0], up: [0, 1, 0], width: 2, height: 2, color: [0.9, 0.9, 0.9], reflectance: 0.9 }]
};
const legacyScene = createScene(legacyInput);
const oldMirror = legacyScene.objects[0];
check('老镜归一化后无背面镀层', oldMirror.backCoating === false && oldMirror.frontTransmission === 0 && oldMirror.backTransmission === 0);
const backRayHit = hitRectangle({ origin: [-3, 0, 0], direction: [1, 0, 0] }, oldMirror);
check('老镜从背面方向不产生命中（只从正面参与观察）', backRayHit === null);
const frontRayHit = hitRectangle({ origin: [3, 0, 0], direction: [-1, 0, 0] }, oldMirror);
check('老镜正面方向照常命中且 face=front', !!frontRayHit && frontRayHit.face === 'front');
const legacyTraceBack = trace(legacyScene, { origin: [-3, 0, 0], direction: [1, 0, 0] }, 0, true);
check('老镜背面观察射线落到天空（不接管光线）', legacyTraceBack.end === 'sky', legacyTraceBack.end);
const legacyLight = directLight({ point: [2, 0, 0], normal: [1, 0, 0] }, legacyScene);
check('原来会挡灯的老镜在原灯段方向仍遮断直射光（环境底亮保留 0.2）',
  legacyLight.blocked === true && legacyLight.transmission === 0 && legacyLight.chain[0]?.id === '老镜',
  chainBrief(legacyLight));

// 字段别名/缺省兼容
const aliasScene = createScene({
  sky: [0, 0, 0], light: [0, 3, 0],
  objects: [{ id: '别名镜', kind: 'mirror', center: [0, 0, 0], normal: [0, 0, 1], up: [0, 1, 0], width: 1, height: 1, color: [1, 1, 1], reflectance: 0.8, transmission: 0.2, back: { transmission: 0.4 } }]
});
const am = aliasScene.objects[0];
check('schema 别名：transmission→正面 0.2，back.transmission→背面 0.4 且启用背镀',
  am.frontTransmission === 0.2 && am.backCoating === true && am.backTransmission === 0.4,
  { front: am.frontTransmission, backCoating: am.backCoating, back: am.backTransmission });
const bareBack = createScene({ sky: [0, 0, 0], light: [0, 3, 0], objects: [{ id: '裸背镀', kind: 'mirror', center: [0, 0, 0], normal: [0, 0, 1], up: [0, 1, 0], width: 1, height: 1, color: [1, 1, 1], reflectance: 0.8, backCoating: true }] }).objects[0];
check('仅声明背面镀层、未设比例 → 两面透光比例均为 0（按不透光）',
  bareBack.backCoating === true && bareBack.frontTransmission === 0 && bareBack.backTransmission === 0);
let threw = false;
try { createScene({ sky: [0, 0, 0], light: [0, 3, 0], objects: [{ id: '坏比例', kind: 'mirror', center: [0, 0, 0], normal: [0, 0, 1], up: [0, 1, 0], width: 1, height: 1, color: [1, 1, 1], reflectance: 0.8, frontTransmission: 1.5 }] }); }
catch { threw = true; }
check('越界透光比例被拒绝', threw);

// ---------- 产物与报告 ----------
await writeFile(resolve(outDir, 'backcoat-scene.json'), JSON.stringify(baseSceneInput(), null, 2));
const report = {
  generatedAt: new Date().toISOString(),
  width: WIDTH, height: HEIGHT, fov: FOV,
  camera: { position: BACK_CAMERA_POSITION, target: BACK_CAMERA_TARGET },
  checks,
  summary: { total: checks.length, passed: checks.filter(c => c.ok).length, failed: checks.filter(c => !c.ok).length },
  matrix: {
    base: { panel: chainBrief(bd), totalTransmission: bd.transmission, mirrorBackFace: back0.result.face, residualRGB: expectedResidual.map(toDisplay) },
    stacked: { chain: chainBrief(sd), totalTransmission: sd.transmission },
    moved: { chain: chainBrief(md), totalTransmission: md.transmission }
  },
  artifacts: ['01-back-view-depth4.png', '02-back-view-depth0.png', '03-stacked-depth4.png', '04-moved-depth0.png', '05-moved-depth4.png', '06-opaque-front-compare.png', 'backcoat-scene.json']
};
await writeFile(resolve(outDir, 'report.json'), JSON.stringify(report, null, 2));

console.log(`\n核对结果：${report.summary.passed}/${report.summary.total} 通过`);
console.log(`产物目录：${outDir}`);
if (report.summary.failed > 0) { console.error('存在失败核对项'); process.exit(1); }
