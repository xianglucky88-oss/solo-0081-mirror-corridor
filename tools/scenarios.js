import { studio } from '../optics/demo.js';
import { createScene } from '../optics/scene.js';
import { orbit } from '../optics/orbit.js';
import { pixelRay } from '../optics/perspective.js';
import { trace } from '../optics/trace.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { evaluate } from '../optics/evaluate.js';
import { hitRectangle } from '../optics/hit-rectangle.js';
import { roughTable, innerShare, sectorWindowShare } from '../optics/rough.js';
import { singleCalibrationScene, pairMirrorScene, edgeGrazeScene } from '../optics/calibration.js';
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
  roughTable() {
    const axes = { right: 0, up: Math.PI / 2, left: Math.PI, down: 3 * Math.PI / 2 };
    return [0, 0.25, 0.5, 0.75, 1].map(r => {
      const table = roughTable(r);
      return {
        roughness: r, maxAngleDeg: r * 10, shareSum: table.reduce((s, d) => s + d.share, 0),
        innerShare: innerShare(table),
        outerWindowShares: Object.fromEntries(Object.entries(axes).map(([k, phi]) => [k, sectorWindowShare(table, phi)]))
      };
    });
  },
  roughCalibration() {
    const rig = singleCalibrationScene(1);
    const scene = createScene(rig.input);
    const result = evaluate(scene, rig.axisRay, 1);
    const weights = {};
    for (const route of result.routes) weights[route.terminal] = (weights[route.terminal] ?? 0) + route.angularWeight;
    const image = render(scene, rig.camera, 63, 39, 1);
    const point = inspect(scene, rig.camera, image, 31, 19);
    return { geometry: rig.geometry, routes: result.routeCount, angularValid: result.angularValid, weights, centerPixel: { rgb: point.rgb, selected: point.selected.terminal, selectedId: point.selectedId } };
  },
  roughPair() {
    const rig = pairMirrorScene({ stop: true });
    const rigOpen = pairMirrorScene({ stop: false });
    const scene = createScene(rig.input), sceneOpen = createScene(rigOpen.input);
    const { width, height, depth, pixel } = rig.frame;
    const image = render(scene, rig.camera, width, height, depth);
    const imageOpen = render(sceneOpen, rigOpen.camera, width, height, depth);
    const point = inspect(scene, rig.camera, image, pixel[0], pixel[1]);
    const pointOpen = inspect(sceneOpen, rigOpen.camera, imageOpen, pixel[0], pixel[1]);
    const stopRoutes = point.routes.filter(r => r.end === 'surface' && r.terminal === 'black-stop');
    let predicted = point.color.slice();
    for (const rt of stopRoutes) {
      const replay = evaluate(sceneOpen, rt.chain.at(-1).ray, depth, { startBounce: rt.bounce });
      const counterfactual = rt.throughput.map((w, i) => w * replay.color[i]);
      for (let i = 0; i < 3; i++) predicted[i] += counterfactual[i] - rt.contribution[i];
    }
    return {
      pixel, stoppedRoutes: stopRoutes.length, totalRoutes: point.routeCount,
      linearWithStop: point.color, linearWithoutStop: pointOpen.color,
      displayWithStop: point.rgb, displayWithoutStop: pointOpen.rgb,
      reconciliationResidual: Math.max(...predicted.map((p, i) => Math.abs(p - pointOpen.color[i])))
    };
  },
  roughEdge() {
    const rig = edgeGrazeScene();
    const scene = createScene(rig.input);
    const mirror = scene.objects.find(o => o.id === 'edge-mirror');
    const hit = hitRectangle(rig.ray, mirror);
    const run = depth => {
      const result = evaluate(scene, rig.ray, depth);
      return {
        depth, routes: result.routeCount, color: result.color,
        angularValid: result.angularValid, angularDropped: result.angularDropped,
        destinations: result.routes.map(r => ({ id: r.id, end: r.end, terminal: r.terminal, weight: r.angularWeight, contribution: r.contribution, sector: r.chain[0]?.scatter?.sector ?? null, valid: r.chain[0]?.scatter?.valid ?? null }))
      };
    };
    return { edgeUv: hit?.uv, edgeAccepted: Boolean(hit), depth0: run(0), depth1: run(1), depth2: run(2) };
  }
};
