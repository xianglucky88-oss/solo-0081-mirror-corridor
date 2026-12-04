import { createScene } from '../optics/scene.js';
import { camera } from '../optics/camera.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { createQuotaRender } from '../optics/quota.js';

let seed = 20261204;
const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const pick = (a, b) => a + rand() * (b - a);
const vec = (a, b) => [pick(a, b), pick(a, b), pick(a, b)];

let failures = 0;
for (let trial = 0; trial < 60; trial++) {
  const objects = [];
  const n = 1 + Math.floor(rand() * 8);
  for (let i = 0; i < n; i++) {
    const kind = ['mirror', 'panel', 'sphere'][Math.floor(rand() * 3)];
    if (kind === 'sphere') {
      objects.push({ id: `球${i}`, kind, center: vec(-8, 8), radius: pick(0.1, 2.5), color: [rand(), rand(), rand()] });
    } else {
      const o = { id: `${kind === 'mirror' ? '镜' : '板'}${i}`, kind, center: vec(-8, 8), normal: vec(-1, 1), up: vec(-1, 1), width: pick(0.2, 9), height: pick(0.2, 9), color: [rand(), rand(), rand()] };
      if (kind === 'mirror') o.reflectance = pick(0.1, 1);
      else if (rand() < 0.4) o.checker = pick(0.2, 3);
      objects.push(o);
    }
  }
  let scene;
  try { scene = createScene({ sky: [rand() * 0.3, rand() * 0.3, rand() * 0.3], light: vec(-9, 9), objects }); }
  catch { continue; }
  const cam = camera(vec(-9, 9), vec(-3, 3), pick(25, 100));
  const depth = Math.floor(rand() * 9);
  const normal = render(scene, cam, 24, 16, depth);
  for (const budget of [1, 5]) {
    const s = createQuotaRender(scene, cam, 24, 16, depth);
    let guard = 0;
    while (!s.complete) { s.runBatch(budget); if (++guard > 1e6) break; }
    const samePixels = normal.pixels.every((v, i) => v === s.pixels[i]);
    const sameCounts = JSON.stringify(normal.counts) === JSON.stringify(s.counts);
    let samePick = true;
    for (const [x, y] of [[0, 0], [12, 8], [23, 15], [7, 3]]) {
      const a = s.pixelInfo(x, y), b = inspect(scene, cam, normal, x, y);
      if (JSON.stringify(a.path) !== JSON.stringify(b.path) || JSON.stringify(a.rgb) !== JSON.stringify(b.rgb) || a.end !== b.end) samePick = false;
    }
    if (!(samePixels && sameCounts && samePick)) { failures++; console.log(`✗ 试验 ${trial} 批额 ${budget}: pixels=${samePixels} counts=${sameCounts} pick=${samePick}`); }
  }
}
console.log(failures ? `${failures} 组不一致` : '60 组随机场景 × 2 种批额全部一致');
process.exit(failures ? 1 : 0);
