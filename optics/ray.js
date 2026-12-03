import { add, scale } from './vector.js';
export const EPSILON = 1e-5;
export const at = (ray, t) => add(ray.origin, scale(ray.direction, t));
