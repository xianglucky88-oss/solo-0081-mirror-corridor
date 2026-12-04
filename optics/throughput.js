import { multiply } from './color.js';
import { scale } from './vector.js';
export const carry = (light, mirror) => multiply(light, scale(mirror.color, mirror.reflectance));
// 反射预算耗尽时显示实际命中面的镜面余色；背面镀层与正面同色，取值一致，
// 但入口同时接受 hit（含 face）或旧版的 mirror 对象。
export const terminateMirror = target => scale((target?.object ?? target).color, 0.16);
