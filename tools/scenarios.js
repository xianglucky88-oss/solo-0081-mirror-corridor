import { studio, projection as projectionSample } from '../optics/demo.js';
import { createScene } from '../optics/scene.js';
import { orbit } from '../optics/orbit.js';
import { pixelRay } from '../optics/perspective.js';
import { trace } from '../optics/trace.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { hitRectangle } from '../optics/hit-rectangle.js';
import { projection as patternAt } from '../optics/projector.js';
import { add, dot, scale, sub, unit } from '../optics/vector.js';
import { toDisplay } from '../optics/color.js';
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
// —— 图案灯验收：与查看器默认机位一致 ——
const projFrame = { width: 96, height: 60, depth: 4 };
const probe = (target, x, y) => inspect(target, camera, projFrame, x, y);
const litSpots = target => {
  const spots = [];
  for (let y = 0; y < projFrame.height; y++) for (let x = 0; x < projFrame.width; x++) {
    const r = probe(target, x, y);
    if (r.pattern?.lit) spots.push({ x, y, rgb: r.rgb, pattern: r.pattern, point: r.path.at(-1).point });
  }
  return spots;
};
const at = (spots, row, col) => spots.find(s => s.pattern.cell[0] === row && s.pattern.cell[1] === col);
const brief = s => s && { x: s.x, y: s.y, rgb: s.rgb, cell: s.pattern.cell, bend: s.pattern.point.map(v => Number(v.toFixed(3))), distance: Number(s.pattern.distance.toFixed(3)) };
const sameRgb = (a, b) => a.every((v, i) => v === b[i]);
const movedOccluder = (center, normal, up, width, height) => createScene({
  ...projectionSample,
  objects: projectionSample.objects.map(o => o.id === '挡片' ? { ...o, center, normal, up, width, height } : o)
});
// 红蓝验收的两种挡片摆法：恰好盖住图案片上的红格（截入射段）；盖住红格折线束中段（截出射段）
export function cutPlacements() {
  const target = createScene(projectionSample);
  const spots = litSpots(target);
  const red = spots.filter(s => s.pattern.cell[0] === 1 && s.pattern.cell[1] === 0);
  const blue = at(spots, 1, 1);
  const { slide, cells, mirror, point } = target.pattern;
  const cellW = slide.halfWidth * 2 / cells[0].length, cellH = slide.halfHeight * 2 / cells.length;
  const uc = (0 + 0.5) * cellW - slide.halfWidth;
  const vc = slide.halfHeight - (1 + 0.5) * cellH;
  const cellCenter = add(slide.center, add(scale(slide.right, uc), scale(slide.up, vc)));
  const centroid = pts => pts.reduce((a, p) => a.map((x, i) => x + p[i] / pts.length), [0, 0, 0]);
  const M = centroid(red.map(s => s.pattern.point)), P = centroid(red.map(s => s.point));
  const mid = M.map((x, i) => (x + P[i]) / 2);
  // 出射挡片：红格四角的光线经镜反射后在束中段平面上的范围，决定挡片尺寸
  const axis = unit(sub(P, M));
  const upWedge = unit(sub(slide.up, scale(axis, dot(slide.up, axis))));
  const rightWedge = unit(sub(slide.right, scale(axis, dot(slide.right, axis))));
  let halfW = 0, halfH = 0;
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const corner = add(cellCenter, add(scale(slide.right, su * cellW / 2), scale(slide.up, sv * cellH / 2)));
    const ray = unit(sub(corner, point));
    const bend = add(point, scale(ray, dot(sub(mirror.center, point), mirror.forward) / dot(ray, mirror.forward)));
    const bounced = sub(ray, scale(mirror.forward, 2 * dot(ray, mirror.forward)));
    const hit = add(bend, scale(bounced, dot(sub(mid, bend), axis) / dot(bounced, axis)));
    const local = sub(hit, mid);
    halfW = Math.max(halfW, Math.abs(dot(local, rightWedge)));
    halfH = Math.max(halfH, Math.abs(dot(local, upWedge)));
  }
  return {
    target, red, blue,
    incident: movedOccluder(cellCenter, slide.forward, slide.up, Math.max(0.1, cellW), Math.max(0.1, cellH)),
    outgoing: movedOccluder(mid, axis, upWedge, Math.max(0.1, 2 * (halfW + 0.02)), Math.max(0.1, 2 * (halfH + 0.02)))
  };
}
const resizedMirror = height => createScene({
  ...projectionSample,
  objects: projectionSample.objects.map(o => o.id === '左镜' ? { ...o, height } : o)
});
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
  // 红蓝相邻两格经左镜投到幕墙：点查亮斑可对照行列、折点与两段去向
  projection() {
    const spots = litSpots(createScene(projectionSample));
    const red = at(spots, 1, 0), blue = at(spots, 1, 1);
    return { lit: spots.length, red: brief(red), blue: brief(blue), redInfo: red?.pattern, blueInfo: blue?.pattern };
  },
  // 挪动挡片：只截断入射段或只截断出射段，红格灭、蓝格照旧
  cuts() {
    const { red, blue, incident, outgoing } = cutPlacements();
    // 直接在墙点上求值图案贡献（出射挡片自己会接住红光、挡住相机看红区的视线）
    const wallPattern = (target, P) => {
      const wall = target.objects.find(o => o.id === '幕墙');
      return patternAt({ point: P, normal: wall.forward, object: wall }, target).info;
    };
    const check = variant => {
      const redNow = red.map(s => wallPattern(variant, s.point));
      const b = probe(variant, blue.x, blue.y);
      return {
        redOut: redNow.every(r => !r.lit),
        redReason: redNow[0].reason,
        blue: { rgb: b.rgb, lit: b.pattern?.lit ?? false },
        blueKept: (b.pattern?.lit ?? false) && sameRgb(b.rgb, blue.rgb)
      };
    };
    return {
      before: { red: red[0].rgb, blue: blue.rgb, redPixels: red.length },
      incidentCut: check(incident),
      outgoingCut: check(outgoing)
    };
  },
  // 镜面的物理边缘截掉部分图案；延长镜面后被截区域重新出现
  edge() {
    const cut = resizedMirror(0.9), tall = resizedMirror(4.5);
    const cutLit = litSpots(cut).length, tallLit = litSpots(tall).length;
    let recovered = null;
    for (const spot of litSpots(tall)) {
      if (spot.pattern.point[1] <= 0.5 || !spot.pattern.color.some(c => c > 0)) continue;
      const P = spot.point;
      const ray = { origin: camera.position, direction: unit(sub(P, camera.position)) };
      const inTall = trace(tall, ray, 4, true);
      const inCut = trace(cut, ray, 4, true);
      if (inTall.end !== 'surface' || !inTall.pattern?.lit || Math.hypot(...sub(inTall.path.at(-1).point, P)) > 1e-3) continue;
      if (inCut.end !== 'surface' || Math.hypot(...sub(inCut.path.at(-1).point, P)) > 1e-3) continue;
      if ((inCut.pattern?.lit ?? true) || inCut.pattern?.reason !== '折点落在镜片实际范围外') continue;
      recovered = {
        point: P.map(v => Number(v.toFixed(3))),
        cut: { lit: false, reason: inCut.pattern.reason },
        tall: { lit: true, cell: inTall.pattern.cell, bend: inTall.pattern.point.map(v => Number(v.toFixed(3))), rgb: inTall.color.map(toDisplay) }
      };
      break;
    }
    return { cutLit, tallLit, recovered };
  },
  // 同一墙点直看与借右镜看：图案行列、折点一致，镜中图按右镜衰减
  consistent() {
    const target = createScene(projectionSample);
    const right = target.objects.find(o => o.id === '右镜');
    const eye = [-3, 1.5, 4];
    for (const spot of litSpots(target)) {
      const P = spot.point;
      const direct = trace(target, { origin: camera.position, direction: unit(sub(P, camera.position)) }, 4, true);
      if (direct.end !== 'surface' || !direct.pattern?.lit) continue;
      if (Math.hypot(...sub(direct.path.at(-1).point, P)) > 1e-3) continue;
      const virtual = [2 * right.center[0] - P[0], P[1], P[2]];
      const across = sub(virtual, eye);
      const bend = across.map((v, i) => eye[i] + v * (right.center[0] - eye[0]) / across[0]);
      const local = sub(bend, right.center);
      if (Math.abs(dot(local, right.up)) > right.halfHeight || Math.abs(dot(local, right.right)) > right.halfWidth) continue;
      const via = trace(target, { origin: eye, direction: unit(sub(bend, eye)) }, 4, true);
      if (via.end !== 'surface' || via.path.length !== 2 || via.path[0].name !== '右镜' || !via.pattern?.lit) continue;
      if (Math.hypot(...sub(via.path.at(-1).point, P)) > 1e-3) continue;
      const bendDelta = Math.hypot(...sub(direct.pattern.point, via.pattern.point));
      return {
        point: P.map(v => Number(v.toFixed(3))),
        direct: { cell: direct.pattern.cell, bend: direct.pattern.point, rgb: direct.color.map(toDisplay) },
        viaRightMirror: { cell: via.pattern.cell, bend: via.pattern.point, rgb: via.color.map(toDisplay) },
        sameCell: direct.pattern.cell.join() === via.pattern.cell.join(),
        sameBend: bendDelta < 1e-4, bendDelta
      };
    }
    return { error: '没有找到可同时直看与借镜看的亮斑' };
  }
};
