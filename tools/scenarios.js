import { studio } from '../optics/demo.js';
import { createScene } from '../optics/scene.js';
import { orbit } from '../optics/orbit.js';
import { pixelRay } from '../optics/perspective.js';
import { trace } from '../optics/trace.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { createFocusGallery } from '../optics/focus-scene.js';
import { lockFocus } from '../optics/focus.js';
import { apertureQuery, renderAperture, traceAperturePoint } from '../optics/aperture.js';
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
  aperture() {
    const g = createFocusGallery({});
    const galleryScene = createScene(g.input);
    const lock = lockFocus(galleryScene, g.camera, g.selection, g.depth);
    const [px, py] = g.centerPixel;
    const query = apertureQuery(galleryScene, g.camera, lock, px, py, g.width, g.height, g.depth, { aperture: g.aperture, grid: 64 });
    const zeroFrame = renderAperture(galleryScene, g.camera, g.width, g.height, g.depth, { aperture: 0, lock });
    const pinFrame = render(galleryScene, g.camera, g.width, g.height, g.depth);
    const broken = createFocusGallery({ mirror2Shift: 3 });
    const brokenScene = createScene(broken.input);
    const brokenLock = lockFocus(brokenScene, broken.camera, broken.selection, broken.depth);
    const centerPoint = traceAperturePoint(galleryScene, g.camera, lock, px, py, g.width, g.height, g.depth, g.aperture, 0.5, 0.5);
    const bafflePoint = traceAperturePoint(galleryScene, g.camera, lock, px, py, g.width, g.height, g.depth, g.aperture, 0.5, 0.7);
    const leakPoint = traceAperturePoint(galleryScene, g.camera, lock, px, py, g.width, g.height, g.depth, g.aperture, 0.95, 0.5);
    return {
      lock: { locked: lock.locked, reason: lock.reason, axisDepth: lock.axisDepth, pointError: lock.pointError, chain: lock.chain?.map(e => `${e.name}(${e.kind})`) },
      pixel: [px, py],
      aperture: g.aperture,
      linear: query.linear.map(x => Number(x.toFixed(6))),
      displayRgb: query.rgb,
      fractions: Object.fromEntries(Object.entries(query.fractions).map(([k, v]) => [k, Number(v.toFixed(6))])),
      samples: query.samples,
      aperturePoints: {
        center: { category: centerPoint.category, path: centerPoint.path.map(e => e.name) },
        baffleStrip: { category: bafflePoint.category, path: bafflePoint.path.map(e => e.name), rgb: bafflePoint.rgb },
        mirrorEdgeLeak: { category: leakPoint.category, path: leakPoint.path.map(e => e.name), end: leakPoint.end }
      },
      zeroApertureMatchesPinhole: Buffer.from(zeroFrame.pixels).equals(Buffer.from(pinFrame.pixels)),
      movedMirrorDefocus: { locked: brokenLock.locked, reason: brokenLock.reason }
    };
  }
};
