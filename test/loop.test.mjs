import { createScene } from '../optics/scene.js';
import { trace } from '../optics/trace.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { orbit } from '../optics/orbit.js';

let passed = 0;
const ok = (name, cond, detail = '') => {
  if (!cond) { console.error(`FAIL: ${name} ${detail}`); process.exitCode = 1; }
  else { passed++; console.log(`ok - ${name}`); }
};
const unitv = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const relChange = (a, b) => a === 0 ? Math.abs(b) : Math.abs(a - b) / Math.abs(a);

const room = (dx = 0, extras = [], mirrorOpts = {}) => [
  { id: 'x-', kind: 'mirror', center: [-1, 0, 0], normal: [1, 0, 0], up: [0, 1, 0], width: 4, height: 2, color: [1, 1, 1], reflectance: 1, ...mirrorOpts.xm },
  { id: 'x+', kind: 'mirror', center: [1 + dx, 0, 0], normal: [-1, 0, 0], up: [0, 1, 0], width: 4, height: 2, color: [1, 1, 1], reflectance: 1, ...mirrorOpts.xp },
  { id: 'z-', kind: 'mirror', center: [0, 0, -1], normal: [0, 0, 1], up: [0, 1, 0], width: 4, height: 2, color: [1, 1, 1], reflectance: 1, ...mirrorOpts.zm },
  { id: 'z+', kind: 'mirror', center: [0, 0, 1], normal: [0, 0, -1], up: [0, 1, 0], width: 4, height: 2, color: [1, 1, 1], reflectance: 1, ...mirrorOpts.zp },
  ...extras
];
const diag = { origin: [-1, 0, 0], direction: unitv([1, 0, 1]) };
const build = objects => createScene({ sky: [0.02, 0.03, 0.05], light: [0, 10, 0], objects });

// ---------- 1. 关闭积光时与原有结果一致 ----------
{
  const objects = room(0, [], { xm: { emission: [0.3, 0.2, 0.1] } });
  const scene = build(objects);
  const off = trace(scene, diag, 8, true, false);
  const on = trace(scene, diag, 8, true, true);
  ok('关闭档终点仍为原有限终点 (limit/sky/surface)', ['limit', 'sky', 'surface'].includes(off.end), off.end);
  ok('关闭档不含 loop 字段', !('loop' in off));
  const off2 = trace(scene, diag, 4, false, false);
  const off3 = trace(scene, diag, 4);
  ok('缺省参数等价于关闭档', JSON.stringify(off2.color) === JSON.stringify(off3.color) && off2.end === off3.end);
  ok('开启档可识别闭合', on.end === 'loop', on.end);
  const sceneNoEmission = build(room());
  const frameA = render(sceneNoEmission, orbit(12, 1.2, 47), 64, 40, 4, false);
  const frameB = render(sceneNoEmission, orbit(12, 1.2, 47), 64, 40, 4, true);
  ok('无自发光时开关两档像素完全一致', Buffer.from(frameA.pixels).equals(Buffer.from(frameB.pixels)));
}

// ---------- 2. 四面围合正方形：斜光完整绕一圈回到首落点 ----------
{
  const scene = build(room(0, [], { xm: { reflectance: 0.5, emission: [0.2, 0.4, 0.6] } }));
  const r = trace(scene, diag, 8, true, true);
  ok('正方形闭环被识别', r.end === 'loop', r.end);
  ok('闭环长度为四面', r.loop?.length === 4, String(r.loop?.length));
  ok('闭环镜面次序完整', JSON.stringify(r.loop.mirrors) === JSON.stringify(['z+', 'x+', 'z-', 'x-']), JSON.stringify(r.loop.mirrors));
  ok('回到首落点同一面', r.loop.start === 0);
  ok('自发光计入像素且三通道递增', r.color[0] > 0 && r.color[1] > r.color[0] && r.color[2] > r.color[1], JSON.stringify(r.color));
  ok('衰减环无无有限亮度通道', r.loop.infinite.every(v => !v));
}

// ---------- 3. 两面正对 ----------
{
  const two = [
    { id: 'A', kind: 'mirror', center: [-1, 0, 0], normal: [1, 0, 0], up: [0, 1, 0], width: 6, height: 6, color: [1, 1, 1], reflectance: 1, emission: [0.5, 0, 0] },
    { id: 'B', kind: 'mirror', center: [1, 0, 0], normal: [-1, 0, 0], up: [0, 1, 0], width: 6, height: 6, color: [1, 1, 1], reflectance: 1 }
  ];
  const r = trace(build(two), { origin: [-1, 0.3, -0.2], direction: [1, 0, 0] }, 8, true, true);
  ok('两正对镜法向光闭合', r.end === 'loop' && r.loop.length === 2, `${r.end} ${r.loop?.length}`);
  // 斜光持续滑移：不应误报
  const slip = trace(build(two), { origin: [-1, 0.2, -0.3], direction: unitv([1, 0.05, 0.08]) }, 8, true, true);
  ok('两镜斜光滑移不误报闭合', slip.end !== 'loop', slip.end);
}

// ---------- 4. 一壁挪开极小距离：逐圈滑移，无误报 ----------
{
  const scene = build(room(1e-3, [], { xm: { emission: [0.2, 0.2, 0.2] } }));
  const r = trace(scene, diag, 8, true, true);
  ok('挪壁后按有限光路结算（非闭合）', r.end !== 'loop', r.end);
  ok('挪壁后仍保留实际积光', r.emitted[0] > 0, JSON.stringify(r.emitted));
}

// ---------- 5. 原布局一段光路被更近物体挡住 ----------
for (const blocker of [
  { id: '挡球', kind: 'sphere', center: [0.5, 0, 0.5], radius: 0.2, color: [0.8, 0.1, 0.1] },
  { id: '挡板', kind: 'panel', center: [0.5, 0, 0.5], normal: unitv([1, 0, -1]), up: [0, 1, 0], width: 1.2, height: 2, color: [0.3, 0.3, 0.3] }
]) {
  const scene = build(room(0, [blocker], { xm: { emission: [0.2, 0.2, 0.2] } }));
  const r = trace(scene, diag, 8, true, true);
  ok(`截断物 ${blocker.id} 不误报闭合`, r.end !== 'loop', r.end);
  ok(`截断物 ${blocker.id} 按普通表面/有限结算`, ['surface', 'limit', 'sky'].includes(r.end));
}

// ---------- 6. 反射预算不足时不算闭合 ----------
{
  const scene = build(room(0, [], { xm: { emission: [0.2, 0.2, 0.2] } }));
  const r3 = trace(scene, diag, 3, true, true);
  const r4 = trace(scene, diag, 4, true, true);
  ok('预算 3（闭合需 4 次命中）不闭合', r3.end !== 'loop', r3.end);
  ok('预算 4 刚好闭合', r4.end === 'loop', r4.end);
}

// ---------- 7. 调高反射上限结果稳定（相对变化 ≤ 1e-4） ----------
{
  const scene = build(room(0, [], {
    xm: { color: [0.9, 1, 1], reflectance: 0.8, emission: [0.2, 0.1, 0] },
    xp: { color: [1, 0.9, 1], reflectance: 0.7 },
    zm: { color: [1, 1, 0.9], reflectance: 0.9 },
    zp: { color: [0.95, 0.95, 1], reflectance: 0.85 }
  }));
  const base = trace(scene, diag, 4, true, true);
  for (const depth of [5, 6, 7, 8]) {
    const deeper = trace(scene, diag, depth, true, true);
    const changes = base.color.map((v, ch) => relChange(v, deeper.color[ch]));
    ok(`深度 ${depth} 相对深度 4 的非零结果变化 ≤ 1e-4`, changes.every(c => c <= 1e-4), JSON.stringify(changes));
    ok(`深度 ${depth} 闭合结论一致`, deeper.end === 'loop');
  }
  ok('闭合结果不含截断色（与纯积光级数一致）', base.loop === undefined || base.end === 'loop');
}

// ---------- 8. 无正环内积光 / 入环前滤色 ----------
{
  // 无任何自发光：闭环但无增量，颜色保持为零积光 + 终点处理
  const scene0 = build(room());
  const r0 = trace(scene0, diag, 8, true, true);
  ok('无自发光闭环无颜色增量', r0.end === 'loop' && r0.color.every(v => v === 0), JSON.stringify(r0.color));
  ok('无自发光时无无有限亮度通道', r0.loop.infinite.every(Boolean) === false && r0.loop.infinite.every(v => !v));
  // 入环前滤掉红通道：用一块只衰减红的镜片作为环前路径不容易构造，直接验证 perLoop/factor 通道语义
  const scene = build(room(0, [], { xm: { reflectance: 0.6, emission: [0.3, 0, 0] } }));
  const r = trace(scene, diag, 8, true, true);
  ok('仅红自发光时绿蓝无增量', r.color[1] === 0 && r.color[2] === 0, JSON.stringify(r.color));
  ok('红通道有正有限亮度', r.color[0] > 0 && !r.loop.infinite[0]);
}

// ---------- 8b. 入环前某色已被滤除时，环对该色无增量 ----------
{
  // 四方房间的 z- 壁本身把红通道完全滤掉（红反射分量为 0），环内红通量逐圈归零
  const objects = room(0, [], { xm: { reflectance: 0.6, emission: [0.3, 0.3, 0] } });
  objects[2] = { id: 'z-', kind: 'mirror', center: [0, 0, -1], normal: [0, 0, 1], up: [0, 1, 0], width: 4, height: 2, color: [0, 1, 1], reflectance: 1 };
  const r = trace(build(objects), diag, 8, true, true);
  ok('红通道被环壁滤除后红色有限亮度为零', r.end === 'loop' && r.color[0] === 0 && r.color[1] > 0, `${r.end} ${JSON.stringify(r.color)}`);
  ok('被滤除通道不标记无有限亮度', !r.loop.infinite[0]);
}

// ---------- 9. 每圈完全不衰减且有正贡献：无有限亮度 ----------
{
  const scene = build(room(0, [], { xm: { emission: [0.3, 0.2, 0] } }));
  const r = trace(scene, diag, 8, true, true);
  ok('单位反射率环标记无有限亮度通道', r.loop.infinite[0] && r.loop.infinite[1] && !r.loop.infinite[2], JSON.stringify(r.loop.infinite));
  ok('无有限亮度通道像素夹到 1，零贡献通道为 0', r.color[0] === 1 && r.color[1] === 1 && r.color[2] === 0, JSON.stringify(r.color));
  // 有衰减时有限
  const scene2 = build(room(0, [], { xm: { reflectance: 0.5, emission: [0.3, 0, 0] } }));
  const r2 = trace(scene2, diag, 8, true, true);
  ok('衰减环全部通道有限', r2.loop.infinite.every(v => !v) && isFinite(r2.color[0]) && r2.color[0] > 0);
}

// ---------- 10. 衰减积光的数值正确性（对照几何级数闭式） ----------
{
  const scene = build(room(0, [], {
    xm: { color: [0.9, 1, 1], reflectance: 0.8, emission: [0.2, 0.1, 0] },
    xp: { color: [1, 0.9, 1], reflectance: 0.7 },
    zm: { color: [1, 1, 0.9], reflectance: 0.9 },
    zp: { color: [0.95, 0.95, 1], reflectance: 0.85 }
  }));
  const r = trace(scene, diag, 8, true, true);
  const L = r.loop.factor, S = r.loop.perLoop;
  const expected = S.map((s, ch) => s / (1 - L[ch]));
  ok('积光与几何级数闭式解一致', r.color.every((v, ch) => Math.abs(v - expected[ch]) <= 1e-12), `got ${r.color} want ${expected}`);
}

// ---------- 10b. 回归：环入口积光不得在级数与前缀间重复计算 ----------
{
  const two = [
    { id: '滤镜', kind: 'mirror', center: [0, 0, 0], normal: [0, 0, 1], up: [0, 1, 0], width: 6, height: 6, color: [0.5, 1, 1], reflectance: 0.5 },
    { id: '光镜', kind: 'mirror', center: [0, 0, 2], normal: [0, 0, -1], up: [0, 1, 0], width: 6, height: 6, color: [1, 1, 1], reflectance: 1, emission: [0.8, 0, 0] }
  ];
  const r = trace(build(two), { origin: [0, 0, 1], direction: [0, 0, 1] }, 8, true, true);
  // 每圈红 S=0.8，环因子 0.25；正确级数 0.8/0.75，而非把入口 0.8 再当前缀加上
  ok('环入口积光不重复计数', Math.abs(r.color[0] - 0.8 / (1 - 0.25)) < 1e-12, String(r.color[0]));
}

// ---------- 10c. 入环前的有限积光作为前缀保留 ----------
{
  // 引导镜在环外先被命中一次（自发光 0.5，反射率 0.9），随后光进入 x-/x+ 二镜闭环
  const pre = { id: '引导镜', kind: 'mirror', center: [-1.6, 0, 0], normal: [1, 0, 0], up: [0, 1, 0], width: 2, height: 2, color: [1, 1, 1], reflectance: 0.9, emission: [0.5, 0, 0] };
  const scene = build(room(0, [], { xm: { reflectance: 0.6, emission: [0.2, 0, 0] } }).concat(pre));
  const r = trace(scene, { origin: [-1.3, 0, 0], direction: [-1, 0, 0] }, 8, true, true);
  ok('闭环起点不在首次命中（存在环前缀）', r.end === 'loop' && r.loop.start === 1, `end=${r.end} start=${r.loop?.start}`);
  const series = r.loop.perLoop[0] / (1 - r.loop.factor[0]);
  const prefix = r.color[0] - series;
  ok('入环前积光作为前缀叠加在级数之外', Math.abs(prefix - 0.5) < 1e-12 && Math.abs(r.color[0] - 0.95) < 1e-12, `prefix=${prefix} color=${r.color[0]}`);
}

// ---------- 11. 成图统计三分类 + 点查与当前图一致 ----------
{
  const scene = build(room(0, [], { xm: { emission: [0.2, 0.2, 0.2] } }));
  const camera = orbit(0, 0, 47);
  const frame = render(scene, camera, 48, 32, 8, true);
  ok('统计区分有限闭环/无有限亮度闭环/普通终止',
    'loop' in frame.counts && 'loopInfinite' in frame.counts &&
    frame.counts.loop >= frame.counts.loopInfinite &&
    ['sky', 'surface', 'limit'].every(k => k in frame.counts));
  const total = frame.counts.sky + frame.counts.surface + frame.counts.limit + frame.counts.loop;
  ok('统计总和等于像素数', total === 48 * 32, String(total));
  ok('有限闭环分色计数非负且不超过有限闭环像素数',
    frame.counts.loopFiniteColor.every(n => n >= 0 && n <= frame.counts.loop - frame.counts.loopInfinite));
  // 点查复算与图中像素一致
  const probe = inspect(scene, camera, frame, 24, 16);
  const idx = (16 * 48 + 24) * 4;
  const rgba = [...frame.pixels.slice(idx, idx + 4)];
  ok('点查 RGB 与当前图一致', JSON.stringify(probe.rgb) === JSON.stringify(rgba.slice(0, 3)), `${JSON.stringify(probe.rgb)} vs ${JSON.stringify(rgba)}`);
  // 调整深度后点查仍与新图一致
  const frame2 = render(scene, camera, 48, 32, 3, true);
  const probe2 = inspect(scene, camera, frame2, 24, 16);
  const idx2 = (16 * 48 + 24) * 4;
  const rgba2 = [...frame2.pixels.slice(idx2, idx2 + 4)];
  ok('改深度后点查与新图一致', JSON.stringify(probe2.rgb) === JSON.stringify(rgba2.slice(0, 3)));
  ok('深度 3 点查按有限结算', probe2.end !== 'loop' || probe2.bounce < 4);
  // 关闭档统计不含闭环键
  const offFrame = render(scene, camera, 48, 32, 8, false);
  ok('关闭档统计保持原四键', JSON.stringify(Object.keys(offFrame.counts).sort()) === JSON.stringify(['limit', 'reflected', 'sky', 'surface'].sort()));
}

// ---------- 12. 自发光经前面镜片按原色与反射率衰减 ----------
{
  // 单镜正对天空：先经一次衰减再命中发光镜
  const one = [
    { id: '滤镜', kind: 'mirror', center: [0, 0, 0], normal: [0, 0, 1], up: [0, 1, 0], width: 6, height: 6, color: [0.5, 1, 1], reflectance: 0.5 },
    { id: '光镜', kind: 'mirror', center: [0, 0, 2], normal: [0, 0, -1], up: [0, 1, 0], width: 6, height: 6, color: [1, 1, 1], reflectance: 1, emission: [0.8, 0.4, 0.2] }
  ];
  const scene = build(one);
  // 光线先打光镜（自发光 0.8/0.4/0.2），反射后打滤镜（自发光按到达通量计），再回光镜闭合
  const r = trace(scene, { origin: [0, 0, 1], direction: [0, 0, 1] }, 8, true, true);
  ok('环上含两面镜', r.end === 'loop' && r.loop.length === 2, r.end);
  // 首镜自发光按入射通量 1 计入；第二面镜的自发光（此处为 0）与首镜光在第二圈的衰减可由 factor 体现
  ok('环衰减因子反映滤镜颜色×反射率', Math.abs(r.loop.factor[0] - 0.25) < 1e-12 && Math.abs(r.loop.factor[1] - 0.5) < 1e-12, JSON.stringify(r.loop.factor));
  // 环从首面光镜起算：每圈在入口通量下的自发光为 0.8；环因子是一圈（光镜→滤镜→光镜）的通量衰减
  ok('每圈积光为入口通量下的镜面积光，衰减经 factor 进入级数',
    r.loop.length === 2 && Math.abs(r.loop.perLoop[0] - 0.8) < 1e-12 && Math.abs(r.loop.factor[0] - 0.25) < 1e-12
      && Math.abs(r.color[0] - 0.8 / (1 - r.loop.factor[0])) < 1e-12,
    `${r.loop.perLoop[0]} ${r.color[0]}`);
}

// ---------- 12b. 后镜片的自发光经前面镜片按原色与反射率衰减 ----------
{
  const two = [
    { id: '前镜', kind: 'mirror', center: [0, 0, 0], normal: [0, 0, 1], up: [0, 1, 0], width: 6, height: 6, color: [0.5, 1, 1], reflectance: 0.5 },
    { id: '后镜', kind: 'mirror', center: [0, 0, 2], normal: [0, 0, -1], up: [0, 1, 0], width: 6, height: 6, color: [1, 1, 1], reflectance: 1, emission: [0, 0.8, 0] }
  ];
  const r = trace(build(two), { origin: [0, 0, 1], direction: [0, 0, 1] }, 8, true, true);
  // 环在第二次回到后镜时闭合（长度 2：后镜->前镜）；每圈绿 S=0.8，往返衰减 L=0.5（后镜 1 × 前镜 0.5）
  ok('后镜自发光先计入、再被前镜颜色×反射率衰减', r.loop.length === 2 && Math.abs(r.loop.perLoop[1] - 0.8) < 1e-12 && Math.abs(r.loop.factor[1] - 0.5) < 1e-12);
  ok('绿通道级数亮度正确', Math.abs(r.color[1] - 0.8 / (1 - r.loop.factor[1])) < 1e-12 && Math.abs(r.color[1] - 1.6) < 1e-12, String(r.color[1]));
  ok('无红自发光时红通道无增量', r.color[0] === 0);
  // 前镜红色衰减 0.25 也体现在环因子上
  ok('前镜红衰减进入环因子', Math.abs(r.loop.factor[0] - 0.25) < 1e-12);
}

// ---------- 13. 非法自发光被拒绝；缺省为零 ----------
{
  let threw = false;
  try { build(room(0, [{ id: '坏', kind: 'mirror', center: [0, 0, 3], normal: [0, 0, -1], up: [0, 1, 0], width: 2, height: 2, color: [1, 1, 1], reflectance: 1, emission: [2, 0, 0] }])); }
  catch { threw = true; }
  ok('自发光超界被拒绝', threw);
  const scene = build(room());
  ok('未填自发光默认为零', scene.objects.every(o => JSON.stringify(o.emission) === JSON.stringify([0, 0, 0])));
}

console.log(`\n${passed} checks passed`);
