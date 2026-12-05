import { add, dot, scale, sub, unit } from './vector.js';
import { multiply } from './color.js';
import { diffuseColor } from './surface.js';
import { blocked } from './blocked.js';
import { EPSILON } from './ray.js';
// 格线归右边或下边的格；最右和最下的外边算片外
function cellAt(slide, cells, point) {
  const displacement = sub(point, slide.center);
  const u = dot(displacement, slide.right) + slide.halfWidth;
  const v = slide.halfHeight - dot(displacement, slide.up);
  const width = slide.halfWidth * 2, height = slide.halfHeight * 2;
  if (u < 0 || u >= width || v < 0 || v >= height) return null;
  const row = Math.floor(v / height * cells.length);
  const col = Math.floor(u / width * cells[0].length);
  return { row, col, color: cells[row][col] };
}
const miss = (info, reason) => ({ color: null, info: { ...info, lit: false, reason } });
// 图案灯只经指定镜的正面作一次理想反射，为漫射表面补光
export function projection(hit, scene) {
  const pattern = scene.pattern;
  if (!pattern) return null;
  const { point, slide, cells, mirror } = pattern;
  if (dot(sub(point, mirror.center), mirror.forward) <= EPSILON ||
      dot(sub(hit.point, mirror.center), mirror.forward) <= EPSILON) return miss({}, '灯或受光点不在镜片正面一侧');
  // 把受光点镜像到镜片背面，与发光点连线交出实际折点
  const offset = dot(sub(hit.point, mirror.center), mirror.forward);
  const behind = sub(hit.point, scale(mirror.forward, offset * 2));
  const across = sub(behind, point);
  const denom = dot(across, mirror.forward);
  if (Math.abs(denom) < EPSILON) return miss({}, '折线与镜面平行');
  const bend = add(point, scale(across, dot(sub(mirror.center, point), mirror.forward) / denom));
  const info = { point: bend };
  const local = sub(bend, mirror.center);
  if (Math.abs(dot(local, mirror.right)) > mirror.halfWidth || Math.abs(dot(local, mirror.up)) > mirror.halfHeight)
    return miss(info, '折点落在镜片实际范围外');
  const incoming = sub(bend, point), outgoing = sub(hit.point, bend);
  const inLength = Math.hypot(...incoming), outLength = Math.hypot(...outgoing);
  if (inLength <= EPSILON || outLength <= EPSILON) return miss(info, '折线退化为一点');
  const lightToMirror = unit(incoming), mirrorToPoint = unit(outgoing);
  Object.assign(info, { lightToMirror, mirrorToPoint, distance: inLength + outLength });
  // 发射方向穿过灯与镜之间的图案片，按行列取色；图案片本身不挡光
  const cosine = dot(lightToMirror, slide.forward);
  if (Math.abs(cosine) < EPSILON) return miss(info, '发射方向与图案片平行');
  const t = dot(sub(slide.center, point), slide.forward) / cosine;
  if (t <= EPSILON || t >= inLength - EPSILON) return miss(info, '图案片不在灯到镜的路线上');
  const cell = cellAt(slide, cells, add(point, scale(lightToMirror, t)));
  if (!cell) return miss(info, '发射方向未命中图案格');
  Object.assign(info, { cell: [cell.row, cell.col], color: cell.color });
  if (blocked(scene, point, bend)) return miss(info, '灯到镜一段被挡');
  if (blocked(scene, bend, hit.point)) return miss(info, '镜到受光点一段被挡');
  const receive = -dot(hit.normal, mirrorToPoint);
  if (receive <= 0) return miss(info, '受光方向背向墙面');
  // 按镜面的线性颜色和反射率衰减，再乘墙面余弦与本色，按折线路程的平方衰减
  const tint = multiply(cell.color, scale(mirror.color, mirror.reflectance));
  const color = scale(multiply(tint, diffuseColor(hit)), receive / (info.distance ** 2));
  return { color, info: { ...info, lit: true } };
}
