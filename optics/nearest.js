import { hitRectangle } from './hit-rectangle.js';
import { hitSphere } from './hit-sphere.js';
export function nearest(ray, scene, limit = Infinity) {
  let best = null;
  for (const o of scene.objects) {
    const hit = o.kind === 'sphere' ? hitSphere(ray, o) : hitRectangle(ray, o);
    if (hit && hit.t < (best?.t ?? limit)) best = hit;
  }
  return best;
}

// 灯段遍历用：返回线段内全部命中，按距离升序（同距按场景对象原顺序）。
export function allHits(ray, scene, limit = Infinity) {
  const hits = [];
  scene.objects.forEach((o, index) => {
    const hit = o.kind === 'sphere' ? hitSphere(ray, o) : hitRectangle(ray, o);
    if (hit && hit.t < limit) hits.push({ ...hit, index });
  });
  return hits.sort((a, b) => (a.t - b.t) || (a.index - b.index));
}
