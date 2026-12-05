import { nearest } from './nearest.js';
import { reflected } from './reflect.js';
import { carry, terminateMirror } from './throughput.js';
import { shade } from './shade.js';
import { add, multiply } from './color.js';
import { evidence } from './evidence.js';
import { accumulateEmission, closeLoop, findLoop } from './loop.js';

export function trace(scene, ray, limit, inspect = false, accumulate = false) {
  const path = [];
  let light = [1, 1, 1];
  if (!accumulate) {
    for (let bounce = 0; bounce <= limit; bounce++) {
      const hit = nearest(ray, scene);
      if (!hit) return { color: multiply(light, scene.sky), path, end: 'sky', bounce };
      if (inspect) path.push(evidence(hit));
      if (hit.object.kind !== 'mirror') return { color: multiply(light, shade(hit, scene)), path, end: 'surface', bounce };
      if (bounce === limit) return { color: multiply(light, terminateMirror(hit.object)), path, end: 'limit', bounce };
      light = carry(light, hit.object);
      ray = reflected(ray, hit);
    }
  }
  let emitted = [0, 0, 0];
  const states = [];
  for (let bounce = 0; bounce <= limit; bounce++) {
    const hit = nearest(ray, scene);
    if (!hit) return { color: add(emitted, multiply(light, scene.sky)), path, end: 'sky', bounce, emitted: emitted.slice() };
    if (inspect) path.push(evidence(hit));
    if (hit.object.kind !== 'mirror') return { color: add(emitted, multiply(light, shade(hit, scene))), path, end: 'surface', bounce, emitted: emitted.slice() };
    emitted = accumulateEmission(emitted, light, hit.object);
    states.push({ object: hit.object, point: hit.point, direction: ray.direction, throughput: light.slice(), emitted: emitted.slice() });
    const loop = findLoop(states);
    if (loop) {
      const closed = closeLoop(states, loop.start, loop.length);
      return {
        color: closed.color.map((value, ch) => closed.infinite[ch] ? 1 : value),
        path, end: 'loop', bounce, emitted: emitted.slice(),
        loop: { start: loop.start, length: loop.length, mirrors: closed.mirrors, factor: closed.factor, perLoop: closed.perLoop, infinite: closed.infinite }
      };
    }
    if (bounce === limit) return { color: add(emitted, multiply(light, terminateMirror(hit.object))), path, end: 'limit', bounce, emitted: emitted.slice() };
    light = carry(light, hit.object);
    ray = reflected(ray, hit);
  }
}
