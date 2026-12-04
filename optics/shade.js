import { scale } from './vector.js';
import { diffuseColor } from './surface.js';
import { directLight, AMBIENT, DIRECT_STRENGTH } from './shadow.js';
// 返回漫反射线性颜色；颜色数组上附带 direct 灯段核对证据（点查/成图共用同一计算）。
export function shade(hit, scene) {
  const direct = directLight(hit, scene);
  const illumination = AMBIENT + DIRECT_STRENGTH * direct.ndotl * direct.transmission;
  const color = scale(diffuseColor(hit), illumination);
  color.direct = direct;
  return color;
}
