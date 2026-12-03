import { sub } from './vector.js';
import { basis } from './basis.js';
export function camera(position, target, angle) {
  if (!Number.isFinite(angle) || angle < 25 || angle > 100) throw Error('视场需要在 25–100 度内');
  const axes = basis(sub(target, position), [0, 1, 0]);
  return { ...axes, right: axes.right.map(x => -x), position, tangent: Math.tan(angle * Math.PI / 360) };
}
