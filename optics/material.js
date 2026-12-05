import { number, triplet } from './validate.js';
export function material(o) {
  const color = triplet(o.color, 0, 1, '颜色');
  if (o.kind === 'mirror') return { color, reflectance: number(o.reflectance, 0.05, 1, '反射率'), emission: triplet(o.emission ?? [0, 0, 0], 0, 1, '自发光') };
  return { color, checker: o.checker == null ? null : number(o.checker, 0.1, 10, '格纹间距') };
}
