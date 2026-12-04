import { hitRectangle } from './hit-rectangle.js';
import { hitSphere } from './hit-sphere.js';
import { reflected } from './reflect.js';
import { carry, terminateMirror } from './throughput.js';
import { diffuseColor } from './surface.js';
import { evidence } from './evidence.js';
import { multiply, toDisplay } from './color.js';
import { add, dot, scale, sub, unit } from './vector.js';
import { EPSILON } from './ray.js';
import { bounds, within } from './bounds.js';
import { pixelRay } from './perspective.js';
function* nearestSteps(ray, entries, limit) {
  let best = null;
  for (const entry of entries) {
    if (!within(ray, entry.box, best?.t ?? limit)) continue;
    const hit = entry.object.kind === 'sphere' ? hitSphere(ray, entry.object) : hitRectangle(ray, entry.object);
    yield;
    if (hit && hit.t < (best?.t ?? limit)) best = hit;
  }
  return best;
}
function* lightSteps(hit, entries, scene) {
  const difference = sub(scene.light, hit.point);
  const distance = Math.hypot(...difference);
  if (distance < EPSILON) return null;
  const direction = unit(difference);
  const origin = add(hit.point, scale(hit.normal, EPSILON * 4));
  const blocker = yield* nearestSteps({ origin, direction }, entries, distance - EPSILON);
  return blocker ? null : direction;
}
function* quotaTrace(scene, entries, ray, limit, state) {
  let light = [1, 1, 1];
  for (let bounce = 0; bounce <= limit; bounce++) {
    state.stage = `第 ${bounce + 1} 段光路求交中`;
    const hit = yield* nearestSteps(ray, entries, Infinity);
    if (!hit) return { color: multiply(light, scene.sky), end: 'sky', bounce };
    state.path.push(evidence(hit));
    if (hit.object.kind !== 'mirror') {
      state.stage = '检查灯光遮挡中';
      const lit = yield* lightSteps(hit, entries, scene);
      const illumination = 0.2 + (lit ? 0.8 * Math.max(0, dot(hit.normal, lit)) : 0);
      return { color: multiply(light, scale(diffuseColor(hit), illumination)), end: 'surface', bounce };
    }
    if (bounce === limit) return { color: multiply(light, terminateMirror(hit.object)), end: 'limit', bounce };
    light = carry(light, hit.object);
    ray = reflected(ray, hit);
  }
}
export function createQuotaRender(scene, camera, width, height, depth) {
  if (![width, height].every(x => Number.isInteger(x) && x >= 1 && x <= 480) || !Number.isInteger(depth) || depth < 0 || depth > 8) throw Error('画幅或反射次数超出范围');
  const total = width * height;
  const entries = scene.objects.map(object => ({ object, box: bounds(object) }));
  const status = new Uint8Array(total);
  const slots = new Array(total).fill(null);
  const priority = [];
  const pixels = new Uint8ClampedArray(total * 4);
  const counts = { sky: 0, surface: 0, limit: 0, reflected: 0 };
  let head = 0, done = 0, spent = 0;
  function ensure(i) {
    if (!slots[i]) {
      const state = { path: [], stage: '待判定' };
      slots[i] = { state, result: null, gen: quotaTrace(scene, entries, pixelRay(camera, i % width, Math.floor(i / width), width, height), depth, state) };
      status[i] = 1;
    }
    return slots[i];
  }
  function take() {
    while (priority.length) {
      const i = priority.pop();
      if (status[i] !== 2) return i;
    }
    while (head < total && status[head] !== 0) head++;
    return head < total ? head : null;
  }
  return {
    width, height, depth, pixels, counts,
    get done() { return done; },
    get total() { return total; },
    get spent() { return spent; },
    get complete() { return done === total; },
    prioritize(x, y) {
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= width || y < 0 || y >= height) return false;
      const i = y * width + x;
      if (status[i] === 2) return false;
      priority.push(i);
      return true;
    },
    runBatch(budget) {
      if (!Number.isInteger(budget) || budget < 1) throw Error('每批至少允许 1 次实际求交');
      let used = 0;
      while (used < budget) {
        const i = take();
        if (i == null) break;
        const slot = ensure(i);
        let step;
        do { step = slot.gen.next(); if (!step.done) used++; } while (!step.done && used < budget);
        if (step.done) {
          slot.result = step.value;
          status[i] = 2;
          pixels.set([...step.value.color.map(toDisplay), 255], i * 4);
          counts[step.value.end]++;
          if (step.value.bounce) counts.reflected++;
          done++;
        } else priority.push(i);
      }
      spent += used;
      return used;
    },
    pixelInfo(x, y) {
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= width || y < 0 || y >= height) throw Error('像素越界');
      const i = y * width + x;
      const slot = slots[i];
      const info = { x, y, done: status[i] === 2, started: status[i] !== 0, path: slot ? slot.state.path : [], stage: slot && status[i] !== 2 ? slot.state.stage : null };
      if (status[i] === 2) {
        const { color, end, bounce } = slot.result;
        Object.assign(info, { color, end, bounce, rgb: color.map(toDisplay) });
      }
      return info;
    }
  };
}
