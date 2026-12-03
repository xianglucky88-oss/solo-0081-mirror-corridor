import { number, triplet } from './validate.js';
import { material } from './material.js';
export function sphere(o) {
  return { id: o.id, kind: 'sphere', center: triplet(o.center, -20, 20, '球心'), radius: number(o.radius, 0.05, 6, '半径'), ...material(o) };
}
