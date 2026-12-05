import { rectangle } from './rectangle.js';
import { sphere } from './sphere.js';
import { pattern } from './pattern.js';
import { triplet } from './validate.js';
export function createScene(input) {
  if (!Array.isArray(input?.objects) || input.objects.length < 1 || input.objects.length > 32) throw Error('场景需要 1–32 个对象');
  const names = new Set();
  const objects = input.objects.map(o => {
    if (!o || typeof o.id !== 'string' || !o.id.trim() || names.has(o.id)) throw Error('对象名称必须非空且唯一');
    names.add(o.id);
    if (!['mirror', 'panel', 'sphere'].includes(o.kind)) throw Error('对象只能是镜片、平板或球体');
    return o.kind === 'sphere' ? sphere(o) : rectangle(o);
  });
  return { objects, sky: triplet(input.sky, 0, 1, '背景色'), light: triplet(input.light, -20, 20, '灯位'), pattern: pattern(input.pattern, objects) };
}
