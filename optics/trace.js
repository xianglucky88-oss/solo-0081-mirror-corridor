import { nearest } from './nearest.js';
import { reflected } from './reflect.js';
import { carry, terminateMirror } from './throughput.js';
import { shade } from './shade.js';
import { multiply } from './color.js';
import { evidence } from './evidence.js';
export function trace(scene, ray, limit, inspect = false) {
  const path = [];
  let light = [1, 1, 1];
  for (let bounce = 0; bounce <= limit; bounce++) {
    const hit = nearest(ray, scene);
    if (!hit) return { color: multiply(light, scene.sky), path, end: 'sky', bounce };
    if (inspect) path.push(evidence(hit));
    if (hit.object.kind !== 'mirror') {
      const detail = inspect ? {} : null;
      const result = { color: multiply(light, shade(hit, scene, detail)), path, end: 'surface', bounce };
      if (detail?.pattern) result.pattern = detail.pattern;
      return result;
    }
    if (bounce === limit) return { color: multiply(light, terminateMirror(hit.object)), path, end: 'limit', bounce };
    light = carry(light, hit.object);
    ray = reflected(ray, hit);
  }
}
