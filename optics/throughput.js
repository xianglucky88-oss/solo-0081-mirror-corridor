import { multiply } from './color.js';
import { scale } from './vector.js';
export const carry = (light, mirror) => multiply(light, scale(mirror.color, mirror.reflectance));
export const terminateMirror = mirror => scale(mirror.color, 0.16);
