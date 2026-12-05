import { createScene } from '../optics/scene.js';
import { shade } from '../optics/shade.js';
import { rectLight } from '../optics/irradiance.js';
import { trace } from '../optics/trace.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { camera } from '../optics/camera.js';
import { orbit } from '../optics/orbit.js';
import { sub, unit } from '../optics/vector.js';
import { studio } from '../optics/demo.js';
import { rig } from '../optics/rig.js';
const REFERENCE = 240;
const LIT = 2.6, DARK = 0.3, PEN = 1.1, MIRROR_SHADOW = 3.5;
const wall = scene => scene.objects.find(o => o.id === '幕墙');
const hitAt = (scene, x) => ({ point: [x, 0.5, -3], normal: [0, 0, 1], object: wall(scene) });
const directAt = (scene, x, n) => rectLight(hitAt(scene, x), scene, n)[0];
const shadedAt = (scene, x, error) => shade(hitAt(scene, x), scene, error)[0];
const close = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
const variant = (objects, light = rig.light) => createScene({ ...rig, light, objects });
const only = (...ids) => variant(rig.objects.filter(o => ['幕墙', ...ids].includes(o.id)));
export function penumbra() {
  const scene = createScene(rig);
  const checks = {};
  const record = (name, ok, detail) => { checks[name] = { ok, ...detail }; };
  const free = only();
  // 全亮：x=2.6 处两片挡片都遮不到灯面，灯后挡板不得影响结果
  const litRef = directAt(scene, LIT, REFERENCE);
  const litFree = directAt(free, LIT, REFERENCE);
  const litBehind = directAt(only('灯后挡板'), LIT, REFERENCE);
  const litCoarse = directAt(scene, LIT, 30);
  record('全亮', close(litRef, litFree, 1e-9) && close(litBehind, litFree, 1e-12) && close(litCoarse, litRef, 0.05),
    { 点: LIT, 粗采样: litCoarse, 参考: litRef, 无挡板: litFree, 仅灯后挡板: litBehind, 容许误差: 0.05 });
  // 全暗：x=0.3 处两片挡片的影子合起来盖住整个灯面（重合处只遮一次）
  const darkDirect = directAt(scene, DARK, REFERENCE);
  const darkShade = shadedAt(scene, DARK, 0.02);
  record('全暗', darkDirect === 0 && close(darkShade, 0.14, 1e-12),
    { 点: DARK, 直射: darkDirect, 着色: darkShade, 仅环境光: 0.14 });
  // 窄半影：x=1.1 处只剩一条窄缝灯面可见；两片挡片影子重合，重复遮挡会得出近零的错误值
  const penRef = directAt(scene, PEN, REFERENCE);
  const penFree = directAt(free, PEN, REFERENCE);
  const penA = directAt(only('挡片甲'), PEN, REFERENCE);
  const penB = directAt(only('挡片乙'), PEN, REFERENCE);
  const doubleCount = penA + penB - penFree;
  const fraction = penRef / penFree;
  record('窄半影', fraction > 0.08 && fraction < 0.3 && penRef > doubleCount + 0.05 * penFree,
    { 点: PEN, 直射: penRef, 无遮挡: penFree, 占比: fraction, 重合若遮两次: doubleCount, 仅挡片甲: penA, 仅挡片乙: penB });
  // 线性颜色误差：缩小误差后同一半影点的亮度仍落在新的容许范围内
  const penShadeRef = 0.7 * (0.2 + penRef);
  const series = [0.05, 0.02, 0.01].map(e => ({ 误差: e, 亮度: shadedAt(scene, PEN, e) }));
  record('误差收敛', series.every(({ 误差, 亮度 }) => close(亮度, penShadeRef, 误差)),
    { 点: PEN, 参考: penShadeRef, 序列: series });
  // 把灯翻面：发光面背对幕墙，直射应为零
  const flipped = variant(rig.objects, { ...rig.light, normal: [0, 0, 1] });
  const flippedDirect = directAt(flipped, LIT, REFERENCE);
  const flippedShade = shadedAt(flipped, LIT, 0.02);
  record('翻面', flippedDirect === 0 && close(flippedShade, 0.14, 1e-12) && litRef > 0.3,
    { 点: LIT, 直射: flippedDirect, 着色: flippedShade, 翻面前: litRef });
  // 旋转灯面应改变直接照明
  const tilt = 40 * Math.PI / 180;
  const tilted = variant(rig.objects, { ...rig.light, normal: [0, Math.sin(tilt), -Math.cos(tilt)] });
  const tiltedRef = directAt(tilted, LIT, REFERENCE);
  const tiltedCoarse = directAt(tilted, LIT, 30);
  record('旋转', Math.abs(tiltedRef - litRef) > 0.06 && close(tiltedCoarse, tiltedRef, 0.05),
    { 点: LIT, 旋转后: tiltedRef, 旋转前: litRef, 粗采样: tiltedCoarse });
  // 镜片实料背面也遮光：x=3.5 位于镜背之后，直射应为零
  const mirrorShadow = directAt(scene, MIRROR_SHADOW, REFERENCE);
  record('镜背遮光', mirrorShadow === 0, { 点: MIRROR_SHADOW, 直射: mirrorShadow });
  // 从镜里看同一处墙：按墙实际收到的光着色（镜反射率 0.9）
  const eye = [0, 0.5, 4.5];
  const mirrorView = x => {
    const image = [6.4 - x, 0.5, -3];
    return trace(scene, { origin: eye, direction: unit(sub(image, eye)) }, 2, true, 0.02);
  };
  const directView = x => trace(scene, { origin: [x, 2.5, 0.5], direction: unit(sub([x, 0.5, -3], [x, 2.5, 0.5])) }, 0, false, 0.02);
  const pairs = [LIT, PEN].map(x => ({ x, 镜中: mirrorView(x), 直视: directView(x) }));
  const mirrorPath = pairs[1].镜中.path.map(h => h.name);
  record('镜中一致', pairs.every(({ 镜中, 直视 }) =>
    镜中.end === 'surface' && 直视.end === 'surface' &&
    镜中.color.every((c, i) => close(c, 0.9 * 直视.color[i], 0.04)))
    && mirrorPath.join('>') === '反光镜>幕墙',
    { 路径: mirrorPath, 对: pairs.map(({ x, 镜中, 直视 }) => ({ 点: x, 镜中: 镜中.color, 直视乘反射率: 直视.color.map(c => 0.9 * c) })) });
  // 预览与点选同一光照：逐像素复算必须完全一致，且要覆盖镜中反射终点
  const view = camera([0, 1.2, 6], [0.5, 0.3, -2], 50);
  const frame = render(scene, view, 48, 30, 2, 0.05);
  let mismatch = 0, mirrorPixel = null, directPixel = null;
  for (let y = 0; y < 30; y++) for (let x = 0; x < 48; x++) {
    const again = inspect(scene, view, frame, x, y);
    const offset = (y * 48 + x) * 4;
    const rgba = [...frame.pixels.slice(offset, offset + 3)];
    if (!again.rgb.every((v, i) => v === rgba[i])) mismatch++;
    const names = again.path.map(h => h.name);
    if (!mirrorPixel && names[0] === '反光镜' && names[1] === '幕墙') mirrorPixel = [x, y];
    if (!directPixel && names[0] === '幕墙') directPixel = [x, y];
  }
  record('预览点选一致', mismatch === 0 && Boolean(mirrorPixel) && Boolean(directPixel),
    { 不一致像素: mismatch, 镜中墙像素: mirrorPixel, 直视墙像素: directPixel });
  // 灯面不得与场景物件相交
  const blocked = [
    { ...rig, light: { ...rig.light, center: [0, 0.5, -1] } },
    { ...rig, light: { ...rig.light, center: [-0.45, 0.55, -1], normal: [0, 0.7, -0.7] } },
    { ...rig, light: { ...rig.light, center: [0, 0.5, -3] } },
    { ...studio, light: { shape: 'rect', center: [-0.55, -0.62, -0.6], normal: [0, 1, 0], up: [0, 0, 1], width: 1, height: 1, color: [5, 5, 5] } }
  ];
  const rejected = blocked.map(input => { try { createScene(input); return false; } catch { return true; } });
  const accepted = [rig, { ...rig, light: { ...rig.light, center: [0, 0.5, -2.98] } }]
    .map(input => { try { createScene(input); return true; } catch { return false; } });
  record('相交校验', rejected.every(Boolean) && accepted.every(Boolean),
    { 相交被拒: rejected, 合法通过: accepted });
  // 原有点灯场景打开后仍照旧
  const legacy = createScene(studio);
  const legacyFrame = render(legacy, orbit(12, 1.2, 47), 96, 60, 4);
  let checksum = 0;
  for (let i = 0; i < legacyFrame.pixels.length; i++) checksum = (checksum + legacyFrame.pixels[i] * (i + 1)) % 1000000007;
  record('点灯照旧', legacy.light.shape === 'point'
    && legacyFrame.counts.sky === 934 && legacyFrame.counts.surface === 4826
    && legacyFrame.counts.limit === 0 && legacyFrame.counts.reflected === 844
    && checksum === 752379637,
    { 灯型: legacy.light.shape, 终点统计: legacyFrame.counts, 像素校验和: checksum });
  return { ok: Object.values(checks).every(c => c.ok), checks };
}
