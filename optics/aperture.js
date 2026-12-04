import { add, scale, sub, unit } from './vector.js';
import { pixelRay } from './perspective.js';
import { trace } from './trace.js';
import { render } from './render.js';
import { toDisplay } from './color.js';
import { focalPlaneIntersection } from './focus.js';

/**
 * 有限孔径相机。
 *
 * 孔径是以原眼点 camera.position 为中心、边与相机 right/up 轴平行的均匀方形，
 * aperture 为方形边长（世界单位）；aperture = 0 退化为原针孔相机。
 *
 * 孔径点坐标约定：
 *   s,t ∈ [0,1]，s=0 为相机左缘、s=1 为右缘（沿 camera.right），
 *   t=0 为下缘、t=1 为上缘（沿 camera.up）；中心为 (0.5,0.5)。
 */
export function aperturePoint(camera, aperture, s, t) {
  return add(
    add(camera.position, scale(camera.right, (s - 0.5) * aperture)),
    scale(camera.up, (t - 0.5) * aperture)
  );
}

/** 某像素原针孔射线在焦平面（穿过锁焦虚像、垂直光轴）上的交点 Q。 */
export function pixelFocusTarget(camera, lock, x, y, width, height) {
  const pinhole = pixelRay(camera, x, y, width, height);
  const hit = focalPlaneIntersection(camera, lock.virtual, pinhole.direction);
  if (!hit) throw Error('焦平面与像素射线无前方交点');
  return { pinhole, target: hit.point, t: hit.t };
}

/**
 * 构造指定孔径点对某像素的孔径光线：从孔径点出发，汇向该像素针孔射线
 * 在焦平面上的交点。方向单位化后交给原追踪器（遮挡/镜缘/预算/光照不变）。
 */
export function apertureRay(camera, lock, x, y, width, height, aperture, s, t) {
  const { pinhole, target } = pixelFocusTarget(camera, lock, x, y, width, height);
  const origin = aperturePoint(camera, aperture, s, t);
  return {
    origin,
    direction: unit(sub(target, origin)),
    target,
    pinholeDirection: pinhole.direction,
    aperture: { s, t }
  };
}

/** 均匀分层网格采样点（每格取中心），n×n 个等面积样本。 */
export function gridSamples(n) {
  if (!Number.isInteger(n) || n < 1 || n > 256) throw Error('采样网格边长需为 1–256 的整数');
  const points = new Array(n * n);
  let k = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    points[k++] = { s: (i + 0.5) / n, t: (j + 0.5) / n, cell: [i, j] };
  }
  return points;
}

export const CATEGORIES = ['focus', 'background', 'other'];
export const CATEGORY_LABELS = {
  focus: '经指定镜路到达对焦板',
  background: '落到背景',
  other: '其余结局'
};

/**
 * 结局分类（按真实追踪结果）：
 *  focus      —— 严格按指定有序镜路命中各有限镜片正面，并最终到达指定对焦平板；
 *  background —— 未命中任何表面（原场景天空背景路径）；
 *  other      —— 其余一切（挡板/地板/球体/别的镜路/反射上限等）。
 */
export function classifyTrace(result, selection) {
  const expected = selection?.mirrors ?? [];
  const mirrorSeq = result.path.filter(e => e.kind === 'mirror').map(e => e.name);
  const terminal = result.path[result.path.length - 1];
  const viaPath = result.end === 'surface'
    && mirrorSeq.length === expected.length
    && mirrorSeq.every((id, i) => id === expected[i])
    && terminal?.kind === 'panel'
    && terminal.name === selection.panelId;
  if (viaPath) return 'focus';
  if (result.end === 'sky') return 'background';
  return 'other';
}

/** 沿孔径上指定的一点复算实际光路（与成图同一追踪器）。 */
export function traceAperturePoint(scene, camera, lock, x, y, width, height, depth, aperture, s, t) {
  if (![s, t].every(v => Number.isFinite(v) && v >= 0 && v <= 1)) throw Error('孔径坐标需在 [0,1] 内');
  const ray = apertureRay(camera, lock, x, y, width, height, aperture, s, t);
  const result = trace(scene, ray, depth, true);
  return {
    x, y, s, t, aperture, ray,
    ...result,
    category: classifyTrace(result, lock.selection),
    rgb: result.color.map(toDisplay)
  };
}

/**
 * 单像素的孔径点查：返回本次成图口径的线性平均颜色、三类孔径面积份额，
 * 以及分层网格上每个样本的分类（供孔径覆盖图）。
 *
 * options: { aperture=0.45, grid=96 }  grid 为每边分层数（grid² 个等面积样本）。
 * 确定性分层网格：面积份额即等面积样本计数，不存在随机估计失败。
 */
export function apertureQuery(scene, camera, lock, x, y, width, height, depth, options = {}) {
  if (!lock?.locked) throw Error('尚未锁焦，无法进行孔径点查');
  if (![x, y].every(Number.isInteger) || !(x >= 0 && x < width && y >= 0 && y < height)) {
    throw Error('像素越界');
  }
  const aperture = options.aperture ?? 0.45;
  if (!Number.isFinite(aperture) || aperture < 0 || aperture > 4) throw Error('孔径边长超出范围 0–4');
  const grid = aperture === 0 ? 1 : (options.grid ?? 96);
  const samples = gridSamples(grid);
  const acc = [0, 0, 0];
  const counts = { focus: 0, background: 0, other: 0 };
  const labels = new Uint8Array(samples.length);
  const sampleColors = new Float32Array(samples.length * 3);
  const samplePaths = [];
  for (let k = 0; k < samples.length; k++) {
    const { s, t } = samples[k];
    const ray = apertureRay(camera, lock, x, y, width, height, aperture, s, t);
    const result = trace(scene, ray, depth, true);
    const category = classifyTrace(result, lock.selection);
    acc[0] += result.color[0]; acc[1] += result.color[1]; acc[2] += result.color[2];
    counts[category]++;
    labels[k] = CATEGORIES.indexOf(category);
    sampleColors[k * 3] = result.color[0];
    sampleColors[k * 3 + 1] = result.color[1];
    sampleColors[k * 3 + 2] = result.color[2];
    samplePaths.push({ s, t, category, end: result.end, path: result.path });
  }
  const n = samples.length;
  const linear = acc.map(c => c / n);
  const fractions = {
    focus: counts.focus / n,
    background: counts.background / n,
    other: counts.other / n
  };
  return {
    x, y, width, height,
    aperture, grid, samples: n,
    linear,
    rgb: linear.map(toDisplay),
    fractions,
    counts,
    categories: CATEGORIES,
    labels,
    sampleColors,
    samplePaths,
    selection: lock.selection,
    tracePoint: (s, t) => traceAperturePoint(scene, camera, lock, x, y, width, height, depth, aperture, s, t)
  };
}

/** 计算单个像素的孔径线性平均（成图用）。 */
export function aperturePixelLinear(scene, camera, lock, x, y, width, height, depth, aperture, grid) {
  const samples = gridSamples(grid);
  const acc = [0, 0, 0];
  for (const { s, t } of samples) {
    const ray = apertureRay(camera, lock, x, y, width, height, aperture, s, t);
    const result = trace(scene, ray, depth, false);
    acc[0] += result.color[0]; acc[1] += result.color[1]; acc[2] += result.color[2];
  }
  return acc.map(c => c / samples.length);
}

/**
 * 有限孔径成图：每个像素先对全部孔径样本的【线性颜色】取平均，
 * 再做原显示变换（sRGB 编码 + 8bit）。
 * 孔径为 0 或未锁焦时直接返回原针孔 render 的结果，画面完全沿用原预览。
 */
export function renderAperture(scene, camera, width, height, depth, options = {}) {
  if (![width, height].every(v => Number.isInteger(v) && v >= 1 && v <= 480)
    || !Number.isInteger(depth) || depth < 0 || depth > 8) {
    throw Error('画幅或反射次数超出范围');
  }
  const aperture = options.aperture ?? 0;
  if (!Number.isFinite(aperture) || aperture < 0 || aperture > 4) throw Error('孔径边长超出范围 0–4');
  if (aperture === 0 || !options.lock?.locked) {
    return render(scene, camera, width, height, depth);
  }
  const grid = options.grid ?? 4;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const linear = new Float64Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const avg = aperturePixelLinear(scene, camera, options.lock, x, y, width, height, depth, aperture, grid);
      const i = (y * width + x) * 4;
      const li = (y * width + x) * 3;
      linear[li] = avg[0]; linear[li + 1] = avg[1]; linear[li + 2] = avg[2];
      pixels[i] = toDisplay(avg[0]);
      pixels[i + 1] = toDisplay(avg[1]);
      pixels[i + 2] = toDisplay(avg[2]);
      pixels[i + 3] = 255;
    }
  }
  return { width, height, pixels, linear, aperture, grid, depth, mode: 'aperture' };
}
