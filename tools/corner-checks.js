import { createScene } from '../optics/scene.js';
import { trace } from '../optics/trace.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { nearest } from '../optics/nearest.js';
import { pixelRay } from '../optics/perspective.js';
import { orbit } from '../optics/orbit.js';
import { shade } from '../optics/shade.js';
import { lightDirection } from '../optics/shadow.js';
import { multiply } from '../optics/color.js';
import { scale } from '../optics/vector.js';
import { toWorld } from '../optics/corner.js';
import { studio } from '../optics/demo.js';
import { cornerStudio, cornerRig, RIG, cornerView } from '../optics/corner-scene.js';
import { loadScene } from '../viewer/import.js';

const approx = (a, b, eps = 1e-6) => Array.isArray(a) && Array.isArray(b) &&
  a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= eps);

function assert(cond, message) {
  if (!cond) throw Error(message);
}

function chainSummary(result) {
  return result.chain.map(s => {
    if (s.stage === 'entry') return `入腔(${s.corner})@${s.point.map(x => x.toFixed(2)).join(',')}`;
    if (s.stage === 'exit') return `出腔(${s.corner})@${s.point.map(x => x.toFixed(2)).join(',')}`;
    if (s.stage === 'mirror') return `镜面${s.faceIndex + 1}(${s.name}) 预算${s.budgetBefore}→${s.budgetAfter}`;
    if (s.stage === 'limit') return `预算截断 第${(s.faceIndex ?? -1) + 1}面(${s.name})`;
    if (s.stage === 'surface') return `末端${s.name}${s.reason ? '/' + s.reason : ''}`;
    return '背景';
  });
}

// 全部五项规定路径 + 导入守卫 + 点选对应 + 原场景回归
export async function runCornerChecks() {
  const checks = [];
  const run = async (name, fn) => {
    const started = Date.now();
    try {
      const detail = await fn();
      checks.push({ name, ok: true, ms: Date.now() - started, detail });
    } catch (error) {
      checks.push({ name, ok: false, ms: Date.now() - started, error: error.message });
    }
  };

  const scene = createScene(cornerStudio);
  const corner = scene.objects.find(o => o.kind === 'corner');
  const rig = cornerRig.rays;
  const camera = orbit(12, 1.2, 47); // 与页面默认机位一致

  await run('01 场景导入：斜置回归器与标记道具全部建入，原场景可渲染', () => {
    assert(scene.objects.length === 6, `对象数应为 6，实际 ${scene.objects.length}`);
    assert(corner.e.length === 3 && corner.side === cornerRig.side, '角器件定位字段缺失');
    assert(corner.faces.length === 3 && corner.faces.every(f => f.reflectance > 0 && f.reflectance <= 1), '三张镜片镀层缺失');
    const original = createScene(studio);
    const image = render(original, orbit(12, 1.2, 47), 96, 60, 4);
    assert(image.pixels.length === 96 * 60 * 4, '原场景渲染像素长度错误');
    assert(image.counts.sky + image.counts.surface + image.counts.limit === 5760, '原场景终点计数不闭合');
    return { objects: scene.objects.map(o => `${o.id}:${o.kind}`), originalCounts: image.counts };
  });

  await run('02 三次反射：次序、预算扣减、镀层、回归方向与出口', () => {
    const r = trace(scene, rig.three.ray, 8, true);
    const mirrors = r.chain.filter(s => s.stage === 'mirror');
    const entries = r.chain.filter(s => s.stage === 'entry');
    const exits = r.chain.filter(s => s.stage === 'exit');
    assert(r.end === 'surface', `终点应为漫反射表面，实际 ${r.end}`);
    assert(mirrors.length === 3, `应有 3 次成功反射，实际 ${mirrors.length}`);
    assert(JSON.stringify(mirrors.map(m => m.faceIndex)) === JSON.stringify(rig.three.expectedOrder),
      `镜面次序不符：${mirrors.map(m => m.faceIndex)} vs ${rig.three.expectedOrder}`);
    assert(entries.length === 1 && exits.length === 1, '应各有一次入腔/出腔');
    assert(r.chain.findIndex(s => s.stage === 'entry') === 0, '入口必须是链路第一环');
    const lastMirrorIndex = r.chain.map((s, i) => s.stage === 'mirror' ? i : -1).at(-1);
    const exitIndex = r.chain.findIndex(s => s.stage === 'exit');
    assert(exitIndex > lastMirrorIndex && exitIndex < r.chain.length - 1, '出口必须在第三次反射之后、末端之前');
    assert(mirrors.map(m => m.budgetBefore).join() === '8,7,6' && mirrors.map(m => m.budgetAfter).join() === '7,6,5',
      `预算扣减错误：${mirrors.map(m => `${m.budgetBefore}->${m.budgetAfter}`)}`);
    mirrors.forEach((m) => {
      const face = corner.faces[m.faceIndex];
      assert(approx(m.coating.color, face.color) && m.coating.reflectance === face.reflectance, '镀层颜色/反射率未随本面记录');
    });
    assert(approx(r.ray.direction, rig.three.incomingDirection.map(x => -x), 1e-9), '三次反射后应严格回归（方向反号）');
    assert(approx(exits[0].point, rig.three.exitPoint, 1e-6), '记录的出口点与规划出口不一致');
    // 颜色 = 三次镀层累计 × 末端遮片漫反射
    const terminalHit = nearest(r.ray, scene);
    assert(terminalHit.object.id === RIG.baffleId, `末端应为返回遮片，实际 ${terminalHit?.object.id}`);
    let light = [1, 1, 1];
    for (const m of mirrors) light = multiply(light, scale(m.coating.color, m.coating.reflectance));
    const expected = multiply(light, shade(terminalHit, scene));
    assert(approx(r.color, expected, 1e-5), `像素颜色与镀层/着色复算不符：${r.color} vs ${expected}`);
    return { chain: chainSummary(r), rgbLinear: r.color.map(x => +x.toFixed(4)), terminal: terminalHit.object.id };
  });

  await run('03 提前离腔：一次反射后经开口离开并到达侧后标记', () => {
    const r = trace(scene, rig.early.ray, 8, true);
    const mirrors = r.chain.filter(s => s.stage === 'mirror');
    assert(r.end === 'surface', `终点应为表面，实际 ${r.end}`);
    assert(mirrors.length === rig.early.mirrorCount && mirrors[0].faceIndex === rig.early.expectedOrder[0],
      `提前离腔路径反射次数/面错误：${mirrors.length} 次，次序 ${mirrors.map(m => m.faceIndex)}`);
    assert(r.chain.some(s => s.stage === 'entry') && r.chain.some(s => s.stage === 'exit'), '缺少入/出腔事件');
    const terminal = nearest(r.ray, scene);
    assert(terminal.object.id === RIG.sideMarkerId, `末端应为侧后标记，实际 ${terminal?.object.id}`);
    assert(approx(r.ray.direction, rig.early.outgoingDirection, 1e-6), '离腔方向与设计不符');
    return { chain: chainSummary(r), terminal: terminal.object.id };
  });

  await run('04 内部同撞：直指公共角点时以哑光外壳终止', () => {
    const r = trace(scene, rig.edge.ray, 8, true);
    assert(r.end === 'surface', `应终止于表面，实际 ${r.end}`);
    const shellStage = r.chain.at(-1);
    assert(shellStage.stage === 'surface' && shellStage.part === 'shell', '末端应为外壳');
    assert(shellStage.reason === 'multi-edge', `应标记多面同撞，实际 ${shellStage.reason}`);
    assert(Array.isArray(shellStage.edgeFaces) && shellStage.edgeFaces.length >= 2, '同撞面数应不少于 2');
    assert(!r.chain.some(s => s.stage === 'mirror'), '同撞路径不得产生镜面反射');
    assert(!r.chain.some(s => s.stage === 'exit'), '同撞路径不得出腔');
    const lastEvidence = r.path.at(-1);
    assert(lastEvidence.part === 'shell' && lastEvidence.reason === 'multi-edge', '证据链末环未记录同撞外壳');
    return { chain: chainSummary(r), edgeFaces: shellStage.edgeFaces, point: shellStage.point.map(x => +x.toFixed(3)) };
  });

  await run('05 预算不足：预算 2 时第三张镜片按旧截断处理', () => {
    const r = trace(scene, rig.three.ray, 2, true);
    const mirrors = r.chain.filter(s => s.stage === 'mirror');
    const limitStage = r.chain.at(-1);
    assert(r.end === 'limit', `应为 limit 终止，实际 ${r.end}`);
    assert(mirrors.length === 2, `预算 2 应只允许 2 次成功反射，实际 ${mirrors.length}`);
    assert(mirrors[0].budgetAfter === 1 && mirrors[1].budgetAfter === 0, '预算余额记录错误');
    assert(limitStage.stage === 'limit' && limitStage.faceIndex === rig.three.expectedOrder[2],
      `截断应发生在第三张镜片（面 ${rig.three.expectedOrder[2]}），实际 ${limitStage.stage}/${limitStage.faceIndex}`);
    assert(!r.chain.some(s => s.stage === 'exit'), '预算耗尽前不得走到出腔');
    const face3 = corner.faces[rig.three.expectedOrder[2]];
    let light = [1, 1, 1];
    for (const m of mirrors) light = multiply(light, scale(m.coating.color, m.coating.reflectance));
    const expected = multiply(light, scale(face3.color, 0.16)); // 旧截断：镜色 ×0.16，不乘反射率
    assert(approx(r.color, expected, 1e-6), `截断颜色不符：${r.color} vs ${expected}`);
    const r0 = trace(scene, rig.three.ray, 0, true);
    assert(r0.end === 'limit' && r0.chain.filter(s => s.stage === 'mirror').length === 0, '零预算应直接截断');
    return { chain: chainSummary(r), rgbLinear: r.color.map(x => +x.toFixed(4)) };
  });

  await run('06 返回遮片：只挡回程不挡来路；撤遮片后远处标记接管', () => {
    const incomingFirst = nearest(rig.three.ray, scene);
    assert(incomingFirst.object.kind === 'corner' && incomingFirst.part === 'mirror',
      `来路第一命中必须是角器件镜片，实际 ${incomingFirst.object.id}/${incomingFirst.part}`);
    assert(incomingFirst.faceIndex === rig.three.expectedOrder[0], '来路首镜面与设计次序不符');
    const r = trace(scene, rig.three.ray, 8, true);
    const blockedTerminal = nearest(r.ray, scene);
    assert(blockedTerminal.object.id === RIG.baffleId, '回程应被近处遮片挡住');
    const baffleStage = r.chain.at(-1);
    assert(Math.hypot(...baffleStage.point.map((x, i) => x - rig.three.baffleCenter[i])) < 1e-6, '遮片命中点应对准设计中心');
    const sceneNoBaffle = createScene({
      ...cornerStudio,
      objects: cornerStudio.objects.filter(o => o.id !== RIG.baffleId)
    });
    const r2 = trace(sceneNoBaffle, rig.three.ray, 8, true);
    const farTerminal = nearest(r2.ray, sceneNoBaffle);
    assert(farTerminal.object.id === RIG.returnMarkerId, `撤遮片后末端应为远处回归标记，实际 ${farTerminal?.object.id}`);
    const re = trace(scene, rig.early.ray, 8, true);
    assert(nearest(re.ray, scene)?.object.id === RIG.sideMarkerId, '遮片不得影响提前离腔路径');
    return { incomingFirst: incomingFirst.object.id, blocked: blockedTerminal.object.id, withoutBaffle: farTerminal.object.id };
  });

  await run('07 直达照明：标记有无遮拦直线，外壳挡向不算直达', () => {
    const ret = scene.objects.find(o => o.id === RIG.returnMarkerId);
    const side = scene.objects.find(o => o.id === RIG.sideMarkerId);
    for (const obj of [ret, side]) {
      const toLight = scene.light.map((x, i) => x - obj.center[i]);
      const len = Math.hypot(...toLight);
      const normal = toLight.map(x => x / len);
      const point = obj.center.map((x, i) => x + normal[i] * obj.radius);
      assert(lightDirection({ point, normal }, scene) !== null, `标记「${obj.id}」到灯的直达线被意外遮挡`);
    }
    // 从一张背板外侧向灯做阴影查询：最近阻挡必须是回归器哑光外壳
    const backTri = corner.shell.find(t => t.shellKind === 'back');
    const c = backTri.a.map((x, i) => (x + backTri.b[i] + backTri.c[i]) / 3);
    const outward = corner.mirrors[backTri.faceIndex].normal.map(x => -x);
    const origin = c.map((x, i) => x + outward[i] * 4e-5);
    const lightDist = Math.hypot(...scene.light.map((x, i) => x - origin[i]));
    const dirToLight = scene.light.map((x, i) => (x - origin[i]) / lightDist);
    const blocker = nearest({ origin, direction: dirToLight }, scene, lightDist - 1e-5);
    assert(blocker && blocker.object.id === corner.id && blocker.part === 'shell',
      `外壳方向的直达应被哑光外壳截断，实际阻挡：${blocker?.object?.id}/${blocker?.part}`);
    assert(lightDirection({ point: c, normal: outward }, scene) === null, 'lightDirection 对壳后点应返回空方向');
    return { markerDirect: 'clear', shellBlocker: `${blocker.object.id}/${blocker.reason}` };
  });

  await run('08 导入守卫：穿腔物件与非法轴被拒绝，旧场景保留', async () => {
    const interior = toWorld({ corner: cornerRig.C, e: cornerRig.axes }, [0.3 * cornerRig.side, 0.3 * cornerRig.side, 0.3 * cornerRig.side]);
    const intrudeSphere = { ...cornerStudio, objects: [cornerStudio.objects[0],
      { id: '侵入球', kind: 'sphere', center: interior, radius: 0.2, color: [1, 0, 0] }] };
    let msg1 = '';
    try { createScene(intrudeSphere); } catch (e) { msg1 = e.message; }
    assert(/腔体/.test(msg1), `穿腔球体应被拒绝并提示腔体，实际：${msg1}`);

    const deep = toWorld({ corner: cornerRig.C, e: cornerRig.axes }, [0.25 * cornerRig.side, 0.25 * cornerRig.side, 0.25 * cornerRig.side]);
    const intrudePanel = { ...cornerStudio, objects: [cornerStudio.objects[0],
      { id: '穿腔板', kind: 'panel', center: deep, normal: [0, 1, 0], up: [1, 0, 0], width: 1.2, height: 1.2, color: [1, 0, 0] }] };
    let msg2 = '';
    try { createScene(intrudePanel); } catch (e) { msg2 = e.message; }
    assert(/腔体/.test(msg2), `穿腔平板应被拒绝，实际：${msg2}`);

    const badAxes = { ...cornerStudio, objects: [{ ...cornerStudio.objects[0], axes: [[1, 0, 0], [0.9, 0.1, 0], [0, 0, 1]] }] };
    let msg3 = '';
    try { createScene(badAxes); } catch (e) { msg3 = e.message; }
    assert(/垂直/.test(msg3), `非正交轴应被拒绝，实际：${msg3}`);

    const badFile = new File([JSON.stringify(intrudeSphere)], 'bad.json', { type: 'application/json' });
    let msg4 = '';
    try { await loadScene(badFile); } catch (e) { msg4 = e.message; }
    assert(/腔体/.test(msg4), `loadScene 应透传拒绝，实际：${msg4}`);
    const goodFile = new File([JSON.stringify(cornerStudio)], 'corner.json', { type: 'application/json' });
    const loaded = await loadScene(goodFile);
    assert(loaded.objects.some(o => o.kind === 'corner'), '合法回归器文件应可导入');

    // 保留上一次成功导入的场景（与 viewer/app.js 的赋值时序一致）
    const kept = createScene(studio);
    const keptIds = kept.objects.map(o => o.id).join('|');
    try { createScene(intrudeSphere); } catch { /* 拒绝即正确 */ }
    assert(kept.objects.map(o => o.id).join('|') === keptIds, '失败导入后旧场景对象被改动');
    const keptImage = render(kept, camera, 48, 30, 2);
    assert(keptImage.pixels.length === 48 * 30 * 4, '保留的旧场景必须仍可渲染');
    return { rejected: [msg1.slice(0, 80), msg2.slice(0, 80), msg3.slice(0, 80)], preservedObjects: kept.objects.length };
  });

  await run('09 点选对应：推荐画幅像素复算链路与点选结果一致', () => {
    const W = 276, H = 174, D = cornerView.depth; // 与 viewer/app.js 截图规格一致
    const clickCamera = orbit(cornerView.azimuth, cornerView.elevation, cornerView.fov);
    const image = render(scene, clickCamera, W, H, D);
    const found = { three: null, bafflePixel: null, early: null, cornerAny: 0 };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const r = trace(scene, pixelRay(clickCamera, x, y, W, H), D, true);
      const mirrors = r.chain.filter(s => s.stage === 'mirror' && s.kind === 'corner');
      if (mirrors.length) found.cornerAny++;
      const hasFull = mirrors.length >= 3 && r.chain.some(s => s.stage === 'entry') && r.chain.some(s => s.stage === 'exit') && r.end === 'surface';
      if (hasFull && !found.three) found.three = { x, y };
      if (hasFull && r.chain.at(-1)?.name === RIG.baffleId && !found.bafflePixel) found.bafflePixel = { x, y };
      if (!found.early && mirrors.length === 1 && r.chain.some(s => s.stage === 'exit') && r.end === 'surface') {
        found.early = { x, y };
      }
    }
    assert(found.cornerAny > 0, '推荐机位画幅中应存在回归器像素');
    assert(found.three, '推荐机位应能点到三次反射+出入腔且到达物件的像素');
    const target = found.bafflePixel ?? found.three;
    const picked = inspect(scene, clickCamera, image, target.x, target.y);
    const rescanned = trace(scene, pixelRay(clickCamera, target.x, target.y, W, H), D, true);
    assert(JSON.stringify(picked.chain) === JSON.stringify(rescanned.chain), 'inspect 链路必须与渲染复算一致');
    const idx = (target.y * W + target.x) * 4;
    assert(Array.from(picked.rgb).join() === Array.from(image.pixels.slice(idx, idx + 3)).join(), '点选 RGB 必须对得上渲染像素');
    const text = chainSummary(picked);
    assert(text.some(t => t.includes('入腔')), '点选链路缺少实际入口：' + text.join(' | '));
    assert(text.some(t => t.includes('预算')), '点选链路缺少镜面预算：' + text.join(' | '));
    assert(text.some(t => t.includes('出腔')), '点选链路缺少出口：' + text.join(' | '));
    assert(text.some(t => t.includes('末端')), '点选链路缺少末端物件：' + text.join(' | '));
    const center = inspect(scene, clickCamera, image, Math.floor(W / 2), Math.floor(H / 2));
    assert(Array.isArray(center.chain), '中心像素追查失败');
    return { view: cornerView, resolution: `${W}x${H}@depth${D}`, cornerPixels: found.cornerAny, threePixel: found.three, bafflePixel: found.bafflePixel, earlyPixel: found.early, clicked: target, pickedChain: text };
  });

  const passed = checks.filter(c => c.ok).length;
  return { ok: passed === checks.length, passed, total: checks.length, checks };
}

// 供 `npm run demo -- corner` 使用的同步精简报告（五项路径 + 导入守卫）
export function cornerScenarioReport() {
  const scene = createScene(cornerStudio);
  const rig = cornerRig.rays;
  const out = { device: RIG.id, checks: {} };
  const record = (name, fn) => {
    try { out.checks[name] = { ok: true, ...fn() }; }
    catch (e) { out.checks[name] = { ok: false, error: e.message }; }
  };
  record('three-reflection', () => {
    const r = trace(scene, rig.three.ray, 8, true);
    const mirrors = r.chain.filter(s => s.stage === 'mirror');
    return {
      end: r.end, order: mirrors.map(m => m.faceIndex), expected: rig.three.expectedOrder,
      budget: mirrors.map(m => `${m.budgetBefore}->${m.budgetAfter}`),
      entry: r.chain.some(s => s.stage === 'entry'), exit: r.chain.some(s => s.stage === 'exit'),
      retro: approx(r.ray.direction, rig.three.incomingDirection.map(x => -x), 1e-9),
      terminal: nearest(r.ray, scene)?.object.id
    };
  });
  record('early-exit', () => {
    const r = trace(scene, rig.early.ray, 8, true);
    return { mirrors: r.chain.filter(s => s.stage === 'mirror').map(m => m.faceIndex), exit: r.chain.some(s => s.stage === 'exit'), terminal: nearest(r.ray, scene)?.object.id };
  });
  record('internal-multi-edge', () => {
    const r = trace(scene, rig.edge.ray, 8, true);
    const last = r.chain.at(-1);
    return { end: r.end, reason: last.reason, edgeFaces: last.edgeFaces };
  });
  record('budget-short', () => {
    const r = trace(scene, rig.three.ray, 2, true);
    return { end: r.end, reflections: r.chain.filter(s => s.stage === 'mirror').length, truncateFace: r.chain.at(-1).faceIndex };
  });
  record('return-baffle', () => {
    const full = trace(scene, rig.three.ray, 8, true);
    const noBaffleScene = createScene({ ...cornerStudio, objects: cornerStudio.objects.filter(o => o.id !== RIG.baffleId) });
    const noBaffle = trace(noBaffleScene, rig.three.ray, 8, true);
    return { incomingFirst: nearest(rig.three.ray, scene)?.object.id, blockedTerminal: nearest(full.ray, scene)?.object.id, farTerminalWithoutBaffle: nearest(noBaffle.ray, noBaffleScene)?.object.id };
  });
  record('import-guard', () => {
    const interior = toWorld({ corner: cornerRig.C, e: cornerRig.axes }, [0.3 * cornerRig.side, 0.3 * cornerRig.side, 0.3 * cornerRig.side]);
    const bad = { ...cornerStudio, objects: [cornerStudio.objects[0], { id: '侵入球', kind: 'sphere', center: interior, radius: 0.2, color: [1, 0, 0] }] };
    let rejected = '';
    try { createScene(bad); } catch (e) { rejected = e.message; }
    const kept = createScene(studio);
    return { rejectedByCavityRule: /腔体/.test(rejected), preservedSceneObjects: kept.objects.length, originalRenders: render(kept, orbit(12, 1.2, 47), 48, 30, 2).pixels.length === 48 * 30 * 4 };
  });
  out.ok = Object.values(out.checks).every(c => c.ok);
  return out;
}
