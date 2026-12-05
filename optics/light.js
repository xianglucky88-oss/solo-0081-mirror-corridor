import { basis } from './basis.js';
import { number, triplet } from './validate.js';
import { rectsCross, rectSphereCross } from './overlap.js';
export const DEFAULT_TOLERANCE = 0.06;
export function tolerance(value) {
  if (value == null) return DEFAULT_TOLERANCE;
  return number(value, 0.004, 0.5, '线性颜色误差');
}
// 灯位三元组仍是原来的点灯；对象形式 { shape: 'rect', center, normal, up, width, height, color } 是矩形面灯
export function createLight(input, objects) {
  if (Array.isArray(input)) return { shape: 'point', position: triplet(input, -20, 20, '灯位') };
  if (input?.shape !== 'rect') throw Error('灯需要位置数组或 rect 灯面描述');
  const light = {
    shape: 'rect',
    center: triplet(input.center, -20, 20, '灯面位置'),
    ...basis(triplet(input.normal, -1, 1, '灯面法线'), triplet(input.up, -1, 1, '灯面向上')),
    halfWidth: number(input.width, 0.1, 28, '灯面宽度') / 2,
    halfHeight: number(input.height, 0.1, 28, '灯面高度') / 2,
    color: triplet(input.color, 0, 64, '灯色')
  };
  for (const o of objects) {
    const cross = o.kind === 'sphere' ? rectSphereCross(light, o) : rectsCross(light, o);
    if (cross) throw Error(`灯面不得与场景物件相交（${o.id}）`);
  }
  return light;
}
