import { rectangle } from './rectangle.js';
import { sphere } from './sphere.js';
import { corner } from './corner.js';
import { assertCornerClearance } from './corner-guard.js';
import { triplet } from './validate.js';
export function createScene(input) {
  if (!Array.isArray(input?.objects) || input.objects.length < 1 || input.objects.length > 32) throw Error('场景需要 1–32 个对象');
  const names = new Set();
  const objects = input.objects.map(o => {
    if (!o || typeof o.id !== 'string' || !o.id.trim() || names.has(o.id)) throw Error('对象名称必须非空且唯一');
    names.add(o.id);
    if (o.kind === 'sphere') return sphere(o);
    if (o.kind === 'corner') return corner(o);
    if (o.kind === 'mirror' || o.kind === 'panel') return rectangle(o);
    throw Error('对象只能是镜片、平板、球体或空心回归反射器');
  });
  // 任何物件穿入回归器腔体都会在此抛错；调用方保留上一次成功导入的场景
  assertCornerClearance(objects);
  return { objects, sky: triplet(input.sky, 0, 1, '背景色'), light: triplet(input.light, -20, 20, '灯位') };
}
