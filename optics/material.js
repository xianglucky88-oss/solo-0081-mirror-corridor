import { number, triplet } from './validate.js';
import { mirrorCoating } from './coating.js';
export function material(o) {
  const color = triplet(o.color, 0, 1, '颜色');
  if (o.kind === 'mirror') {
    return { color, reflectance: number(o.reflectance, 0.05, 1, '反射率'), ...mirrorCoating(o) };
  }
  return { color, checker: o.checker == null ? null : number(o.checker, 0.1, 10, '格纹间距') };
}
