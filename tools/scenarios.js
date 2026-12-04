import { studio } from '../optics/demo.js';
import { createScene } from '../optics/scene.js';
import { orbit } from '../optics/orbit.js';
import { pixelRay } from '../optics/perspective.js';
import { trace } from '../optics/trace.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { hitRectangle } from '../optics/hit-rectangle.js';
import { baseSceneInput, stackedSceneInput, movedSceneInput, panelProbe, mirrorBackProbe, renderScene } from './backcoat.js';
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
  backcoat() {
    const brief = result => ({
      end: result.end,
      chain: result.direct?.chain.map(e => ({ id: e.id, face: e.face, transmission: e.transmission, action: e.action })) ?? [],
      totalTransmission: result.direct?.transmission ?? 1,
      color: result.color
    });
    const base = panelProbe(baseSceneInput(), 4);
    const stacked = panelProbe(stackedSceneInput(), 4);
    const moved = panelProbe(movedSceneInput(), 4);
    const back0 = mirrorBackProbe(baseSceneInput(), 0);
    return {
      basePicture: { ...brief(base.result), mirrorBackAtDepth0: { end: back0.result.end, face: back0.result.face, color: back0.result.color } },
      stacked: brief(stacked.result),
      movedBehindLight: brief(moved.result),
      frameCounts: renderScene(baseSceneInput(), 4).counts
    };
  }
};
