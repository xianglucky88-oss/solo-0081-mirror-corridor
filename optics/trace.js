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
      const shaded = shade(hit, scene);
      return { color: multiply(light, shaded), direct: shaded.direct, path, end: 'surface', bounce };
    }
    if (bounce === limit) {
      return { color: multiply(light, terminateMirror(hit)), path, end: 'limit', bounce, face: hit.face ?? null };
    }
    // 每一次反射都按本次命中的实际入射面取值；背镀镜两面的颜色/反射率与正面相同。
    light = carry(light, hit.object);
    ray = reflected(ray, hit);
  }
}
