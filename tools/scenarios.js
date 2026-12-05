import { studio } from '../optics/demo.js';
import { createScene } from '../optics/scene.js';
import { orbit } from '../optics/orbit.js';
import { pixelRay } from '../optics/perspective.js';
import { trace } from '../optics/trace.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { hitRectangle } from '../optics/hit-rectangle.js';
const scene = createScene(studio), camera = orbit(12, 1.2, 47);
const frame = depth => render(scene, camera, 96, 60, depth);
const scan = depth => {
  let best;
  for (let y = 0; y < 60; y++) for (let x = 0; x < 96; x++) {
    const result = trace(scene, pixelRay(camera, x, y, 96, 60), depth, true);
    if (!best || result.bounce > best.bounce) best = result;
  }
  return best;
};
const unitv = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
const room = (dx = 0, extras = [], opts = {}) => [
  { id: 'x-', kind: 'mirror', center: [-1, 0, 0], normal: [1, 0, 0], up: [0, 1, 0], width: 4, height: 2, color: [1, 1, 1], reflectance: 0.6, emission: [0.2, 0.4, 0.6], ...opts.xm },
  { id: 'x+', kind: 'mirror', center: [1 + dx, 0, 0], normal: [-1, 0, 0], up: [0, 1, 0], width: 4, height: 2, color: [1, 1, 1], reflectance: 1 },
  { id: 'z-', kind: 'mirror', center: [0, 0, -1], normal: [0, 0, 1], up: [0, 1, 0], width: 4, height: 2, color: [1, 1, 1], reflectance: 1 },
  { id: 'z+', kind: 'mirror', center: [0, 0, 1], normal: [0, 0, -1], up: [0, 1, 0], width: 4, height: 2, color: [1, 1, 1], reflectance: 1 },
  ...extras
];
const loopScene = (dx = 0, extras = [], opts = {}) => createScene({ sky: [0.02, 0.03, 0.05], light: [0, 10, 0], objects: room(dx, extras, opts) });
const diagonal = { origin: [-1, 0, 0], direction: unitv([1, 0, 1]) };
export const scenarios = {
  orbit() { return { before: camera, after: orbit(-18, 2.4, 56) }; },
  perspective() { return { left: pixelRay(camera, 0, 17, 96, 60), right: pixelRay(camera, 95, 17, 96, 60) }; },
  nearest() { return trace(scene, pixelRay(camera, 48, 24, 96, 60), 4, true); },
  boundary() { const mirror = scene.objects[0]; return { inside: hitRectangle({ origin:[0,0,-.35], direction:[-1,0,0] }, mirror)?.uv, outside: hitRectangle({ origin:[0,4,-.35], direction:[-1,0,0] }, mirror) }; },
  reflection() { return scan(1); },
  recursive() { return trace(scene, { origin: [0, .6, -.3], direction: [1, 0, 0] }, 8, true); },
  shading() { return trace(scene, pixelRay(camera, 48, 49, 96, 60), 4, true); },
  raster() { const image = frame(4); return { counts: image.counts, bytes: image.pixels.length }; },
  pixel() { const image = frame(4); const point = inspect(scene, camera, image, 48, 30); return { point, rgba: [...image.pixels.slice((30 * 96 + 48) * 4, (30 * 96 + 48) * 4 + 4)] }; },
  limit() { return { off: frame(0).counts, on: frame(5).counts }; },
  closure() {
    const closed = trace(loopScene(), diagonal, 8, true, true);
    const slipped = trace(loopScene(1e-3), diagonal, 8, true, true);
    const blocked = trace(loopScene(0, [{ id: '挡球', kind: 'sphere', center: [0.5, 0, 0.5], radius: 0.2, color: [0.8, 0.1, 0.1] }]), diagonal, 8, true, true);
    return {
      closed: { end: closed.end, length: closed.loop?.length, mirrors: closed.loop?.mirrors, color: closed.color, infinite: closed.loop?.infinite },
      slipped: { end: slipped.end, emitted: slipped.emitted },
      blocked: { end: blocked.end, emitted: blocked.emitted }
    };
  },
  accumulation() {
    const finite = trace(loopScene(), diagonal, 4, true, true);
    const deeper = trace(loopScene(), diagonal, 8, true, true);
    const endless = trace(loopScene(0, [], { xm: { reflectance: 1, emission: [0.3, 0, 0] } }), diagonal, 8, true, true);
    return {
      finite: { end: finite.end, factor: finite.loop?.factor, perLoop: finite.loop?.perLoop, color: finite.color },
      stable: finite.color.map((v, ch) => ({ value: v, relativeChange: Math.abs(v - deeper.color[ch]) / v })),
      endless: { end: endless.end, infinite: endless.loop?.infinite, color: endless.color }
    };
  },
  loopStats() {
    const closedScene = loopScene();
    const image = render(closedScene, orbit(0, 0, 47), 64, 40, 8, true);
    const point = inspect(closedScene, orbit(0, 0, 47), image, 32, 20);
    // 水平光线扇面（y 分量为零）：整数比方向是正方形的周期轨道，其余为持续滑移交由有限光路结算
    const periodic = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [1, 0, 2], [1, 0, -2], [2, 0, 1], [2, 0, -1], [1, 0, 3], [3, 0, 1]];
    const slipping = [[1.3, 0, 0.7], [0.4, 0, 1.1], [1, 0, Math.SQRT2], [2.7, 0, -1.3]];
    const fan = [...periodic, ...slipping].map(direction => trace(closedScene, { origin: [0, 0, 0], direction: unitv(direction) }, 8, true, true));
    const loops = fan.filter(r => r.end === 'loop');
    const endlessScene = loopScene(0, [], { xm: { reflectance: 1, emission: [0.3, 0.3, 0.3] } });
    const endless = trace(endlessScene, diagonal, 8, true, true);
    return {
      imageCounts: image.counts,
      rayFan: { total: fan.length, finiteLoops: loops.filter(r => !r.loop.infinite.some(Boolean)).length, infiniteLoops: loops.filter(r => r.loop.infinite.some(Boolean)).length, ordinary: fan.length - loops.length },
      infiniteChannel: { end: endless.end, infinite: endless.loop?.infinite },
      pixel: { end: point.end, rgb: point.rgb }
    };
  }
};
