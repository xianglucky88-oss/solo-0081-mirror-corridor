import { studio } from '../optics/demo.js';
import { createScene } from '../optics/scene.js';
import { orbit } from '../optics/orbit.js';
import { camera } from '../optics/camera.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { createQuotaRender } from '../optics/quota.js';

let failures = 0;
function check(label, cond) {
  console.log(`${cond ? '✓' : '✗'} ${label}`);
  if (!cond) failures++;
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function finish(session, budget) {
  let guard = 0;
  while (!session.complete) { session.runBatch(budget); if (++guard > 5e6) throw Error('批次数失控'); }
  return session;
}
const sameImage = (normal, s) => normal.pixels.every((v, i) => v === s.pixels[i]) && eq(normal.counts, s.counts);

// 1. 多深度、多批额下与普通预览逐像素一致，且累计求交数与批额无关（接续不重复）
{
  const scene = createScene(studio);
  const cam = orbit(12, 1.2, 47);
  for (const depth of [0, 4, 8]) {
    const normal = render(scene, cam, 96, 60, depth);
    let spent = null;
    for (const budget of [1, 3, 7, 100000]) {
      const s = finish(createQuotaRender(scene, cam, 96, 60, depth), budget);
      check(`深度${depth} 批额${budget} 像素与统计同普通预览`, sameImage(normal, s));
      if (spent === null) spent = s.spent;
      else check(`深度${depth} 批额${budget} 累计求交 ${s.spent} 次与批额1相同`, s.spent === spent);
    }
  }
}

// 2. 已完成像素的点选路径与普通预览一致
{
  const scene = createScene(studio), cam = orbit(12, 1.2, 47);
  const normal = render(scene, cam, 96, 60, 4);
  const s = finish(createQuotaRender(scene, cam, 96, 60, 4), 5);
  let ok = true;
  for (const [x, y] of [[48, 30], [10, 10], [90, 50], [0, 0], [95, 59], [48, 5], [30, 45]]) {
    const a = s.pixelInfo(x, y), b = inspect(scene, cam, normal, x, y);
    if (!(eq(a.path, b.path) && eq(a.rgb, b.rgb) && a.end === b.end && a.bounce === b.bounce)) ok = false;
  }
  check('已完成像素点选路径与普通预览一致', ok);
}

// 3. 微场景精确核对中途停续：未查完最近命中不入路径，未查完遮挡不结算
{
  const scene = createScene({
    sky: [0.02, 0.02, 0.02], light: [4, 5, 0], objects: [
      { id: '平板', kind: 'panel', center: [0, 0, 0], normal: [0, 1, 0], up: [0, 0, -1], width: 10, height: 10, color: [0.5, 0.5, 0.5] },
      { id: '球丙', kind: 'sphere', center: [3, 3.8, 0], radius: 0.35, color: [0.1, 0.1, 0.9] },
      { id: '球乙', kind: 'sphere', center: [2, 2.6, 0], radius: 0.35, color: [0.1, 0.9, 0.1] },
      { id: '球甲', kind: 'sphere', center: [1, 1.2, 0], radius: 0.35, color: [0.9, 0.1, 0.1] }
    ]
  });
  const cam = camera([0, 3, 0.5], [0, 0, 0], 25);
  const s = createQuotaRender(scene, cam, 9, 9, 4);
  check('点选未完成像素入优先队列', s.prioritize(4, 4));
  check('第一批用 1 次求交', s.runBatch(1) === 1 && s.spent === 1);
  let info = s.pixelInfo(4, 4);
  check('主光线查询未走完，暂定命中不入路径', !info.done && info.path.length === 0 && s.done === 0);
  check('未结算像素不计入终点统计', s.counts.sky + s.counts.surface + s.counts.limit === 0);
  check('第二批后路径只入已确定的平板', s.runBatch(1) === 1 && s.pixelInfo(4, 4).path.length === 1 && s.pixelInfo(4, 4).path[0].name === '平板');
  info = s.pixelInfo(4, 4);
  check('遮挡检查进行中，颜色不结算', !info.done && info.stage.includes('遮挡') && s.done === 0);
  s.runBatch(1); s.runBatch(1);
  check('阴影线求交计入本批，遮挡仍未查完', s.spent === 4 && !s.pixelInfo(4, 4).done && s.done === 0);
  s.runBatch(1);
  info = s.pixelInfo(4, 4);
  check('遮挡查完才结算完成', info.done && s.done === 1 && s.counts.surface === 1);
  const normal = render(scene, cam, 9, 9, 4);
  const direct = inspect(scene, cam, normal, 4, 4);
  check('微场景点选与普通预览一致', eq(info.path, direct.path) && eq(info.rgb, direct.rgb) && info.end === direct.end);
  check('微场景整幅与普通预览一致', sameImage(normal, finish(s, 1000)));
}

// 4. 斜镜折向同位异色平板：场景里排前面的被看到，两模式同步变化
{
  const mirror = { id: '斜镜', kind: 'mirror', center: [0, 0, 0], normal: [-1, 0, 1], up: [0, 1, 0], width: 4, height: 4, color: [1, 1, 1], reflectance: 1 };
  const red = { id: '红板', kind: 'panel', center: [0, 0, 3], normal: [0, 0, -1], up: [0, 1, 0], width: 4, height: 4, color: [0.8, 0.1, 0.1] };
  const green = { id: '绿板', kind: 'panel', center: [0, 0, 3], normal: [0, 0, -1], up: [0, 1, 0], width: 4, height: 4, color: [0.1, 0.8, 0.1] };
  const cam = camera([-4, 0, 0], [0, 0, 0], 47);
  const run = order => {
    const scene = createScene({ sky: [0.02, 0.02, 0.03], light: [0, 5, 2], objects: [mirror, ...(order === 'red' ? [red, green] : [green, red])] });
    const normal = render(scene, cam, 9, 9, 4);
    const quota = finish(createQuotaRender(scene, cam, 9, 9, 4), 1);
    const info = quota.pixelInfo(4, 4);
    return { normal, quota, info, direct: inspect(scene, cam, normal, 4, 4) };
  };
  const a = run('red'), b = run('green');
  check('红板在前：两模式整幅一致', sameImage(a.normal, a.quota));
  check('绿板在前：两模式整幅一致', sameImage(b.normal, b.quota));
  check('红板在前看到红板', a.info.path[0].name === '斜镜' && a.info.path[1].name === '红板' && eq(a.info.path, a.direct.path));
  check('绿板在前看到绿板', b.info.path[0].name === '斜镜' && b.info.path[1].name === '绿板' && eq(b.info.path, b.direct.path));
  check('同距离命中按场景先后取舍，两模式同样变化', !eq(a.info.rgb, b.info.rgb) && eq(a.info.rgb, a.direct.rgb) && eq(b.info.rgb, b.direct.rgb));
}

// 5. 球从板到灯的有效遮挡段移到灯后：两模式颜色同样变化
{
  const build = sy => createScene({
    sky: [0.02, 0.02, 0.02], light: [0, 5, 0], objects: [
      { id: '地板', kind: 'panel', center: [0, -1, 0], normal: [0, 1, 0], up: [0, 0, -1], width: 10, height: 10, color: [0.5, 0.5, 0.5] },
      { id: '球', kind: 'sphere', center: [0, sy, 0], radius: 1, color: [0.9, 0.2, 0.2] }
    ]
  });
  const cam = camera([3, 2, 4], [0, -1, 0], 47);
  const run = sy => {
    const scene = build(sy);
    const normal = render(scene, cam, 9, 9, 4);
    const quota = finish(createQuotaRender(scene, cam, 9, 9, 4), 1);
    return { normal, quota, info: quota.pixelInfo(4, 4) };
  };
  const blocked = run(2), behind = run(8);
  check('遮挡段在板灯之间：两模式整幅一致', sameImage(blocked.normal, blocked.quota));
  check('遮挡段移到灯后：两模式整幅一致', sameImage(behind.normal, behind.quota));
  check('灯后物件不遮光，两模式同样变亮', eq(blocked.info.rgb, [89, 89, 89]) && eq(behind.info.rgb, [188, 188, 188]));
}

// 6. 包围范围与光段不相交的物件被粗筛排除，不做实际求交
{
  const extras = [
    { id: '远球甲', kind: 'sphere', center: [-8, 3, 15], radius: 2, color: [0.5, 0.2, 0.2] },
    { id: '远球乙', kind: 'sphere', center: [8, -2, 16], radius: 1.5, color: [0.2, 0.5, 0.2] },
    { id: '远板', kind: 'panel', center: [0, 6, 15], normal: [0, 0, -1], up: [0, 1, 0], width: 3, height: 3, color: [0.3, 0.3, 0.6] },
    { id: '远镜', kind: 'mirror', center: [-5, -4, 17], normal: [0, 0, -1], up: [0, 1, 0], width: 2, height: 2, color: [1, 1, 1], reflectance: 0.5 }
  ];
  const base = createScene(studio);
  const wide = createScene({ sky: studio.sky, light: studio.light, objects: [...studio.objects, ...extras] });
  const cam = orbit(12, 1.2, 47);
  const a = finish(createQuotaRender(base, cam, 96, 60, 4), 11);
  const b = finish(createQuotaRender(wide, cam, 96, 60, 4), 11);
  check('包围范围外的物件不做实际求交', a.spent === b.spent);
  check('包围范围外的物件不影响画面', a.pixels.every((v, i) => v === b.pixels[i]) && eq(a.counts, b.counts));
}

// 7. 批额 1 查到完成后中途换机位：旧批次不算入新图，新图点选与导出闸口正确
{
  const scene = createScene(studio);
  const camA = orbit(12, 1.2, 47);
  const a = createQuotaRender(scene, camA, 96, 60, 4);
  a.prioritize(48, 30);
  let batches = 0, usedSum = 0, maxUsed = 0;
  while (!a.pixelInfo(48, 30).done) { const u = a.runBatch(1); maxUsed = Math.max(maxUsed, u); usedSum += u; batches++; }
  check('批额 1 每批至多 1 次求交且累计守恒', maxUsed <= 1 && a.spent === usedSum);
  check('批额 1 逐批把点选镜路查到完成', a.pixelInfo(48, 30).done && a.done >= 1);
  check('已完成像素不再接受优先', !a.prioritize(48, 30));
  check('换机位前旧图未出完不能导出', !a.complete);
  const camB = orbit(-18, 2.4, 56);
  const b = createQuotaRender(scene, camB, 96, 60, 4);
  const blank = b.pixels.every(v => v === 0) && b.done === 0 && b.spent === 0 && b.counts.sky + b.counts.surface + b.counts.limit + b.counts.reflected === 0;
  check('换机位后旧批次像素、路径和统计不算入新图', blank && !b.complete);
  b.prioritize(48, 30);
  b.runBatch(1);
  check('新图中途仍不能导出', !b.complete);
  finish(b, 1);
  const normalB = render(scene, camB, 96, 60, 4);
  check('新图出完才能导出且与普通预览一致', b.complete && sameImage(normalB, b));
  const info = b.pixelInfo(48, 30), direct = inspect(scene, camB, normalB, 48, 30);
  check('新图点选路径与普通预览一致', eq(info.path, direct.path) && eq(info.rgb, direct.rgb) && info.end === direct.end);
}

// 8. 镜背不产生反射路径，两模式一致
{
  const scene = createScene({
    sky: [0.02, 0.02, 0.02], light: [0, 5, 0], objects: [
      { id: '镜', kind: 'mirror', center: [0, 0, 0], normal: [1, 0, 0], up: [0, 1, 0], width: 4, height: 4, color: [1, 1, 1], reflectance: 0.9 },
      { id: '板', kind: 'panel', center: [2, 0, 0], normal: [-1, 0, 0], up: [0, 1, 0], width: 4, height: 4, color: [0.2, 0.6, 0.9] }
    ]
  });
  const cam = camera([-4, 0, 0], [0, 0, 0], 47);
  const normal = render(scene, cam, 9, 9, 4);
  const quota = finish(createQuotaRender(scene, cam, 9, 9, 4), 1);
  const info = quota.pixelInfo(4, 4);
  check('镜背不接管光线，两模式一致', sameImage(normal, quota) && info.path.length === 1 && info.path[0].name === '板' && info.end === 'surface');
}

// 9. 参数校验
{
  const scene = createScene(studio), cam = orbit(12, 1.2, 47);
  const s = createQuotaRender(scene, cam, 9, 9, 4);
  let thrown = 0;
  for (const bad of [0, -1, 1.5, NaN]) { try { s.runBatch(bad); } catch { thrown++; } }
  check('每批求交次数最少为 1 的整数', thrown === 4);
  check('越界点选拒绝', s.prioritize(-1, 0) === false && s.prioritize(9, 0) === false);
  let bound = 0;
  try { s.pixelInfo(0, 9); } catch { bound++; }
  try { createQuotaRender(scene, cam, 9, 9, 9); } catch { bound++; }
  check('越界像素与超范围反射次数拒绝', bound === 2);
}

console.log(failures ? `\n${failures} 项未通过` : '\n全部通过');
process.exit(failures ? 1 : 0);
