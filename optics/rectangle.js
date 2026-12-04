import { basis } from './basis.js';
import { number, triplet } from './validate.js';
import { material } from './material.js';
import { parseRoughness } from './rough.js';
export function rectangle(o) {
  const normal = triplet(o.normal, -1, 1, '法线');
  const up = triplet(o.up, -1, 1, '向上方向');
  const roughness = o.kind === 'mirror' ? parseRoughness(o.roughness) : 0;
  return { id: o.id, kind: o.kind, center: triplet(o.center, -20, 20, '位置'), ...basis(normal, up),
    halfWidth: number(o.width, 0.1, 28, '宽度') / 2,
    halfHeight: number(o.height, 0.1, 28, '高度') / 2, roughness, ...material(o) };
}
