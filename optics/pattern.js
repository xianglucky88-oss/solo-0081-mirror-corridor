import { basis } from './basis.js';
import { number, triplet } from './validate.js';
// 可选图案灯：发光点、位于它前方的矩形图案片、横纵等分格的线性 RGB，以及负责转投的原有镜片。
// 图案格是投影光源的亮度，允许 0–64 的线性值；cells 按行从上到下、列从左到右排列。
export function pattern(input, objects) {
  if (input == null) return null;
  if (typeof input !== 'object') throw Error('图案灯定义需要对象');
  const point = triplet(input.point, -20, 20, '图案灯位置');
  const slide = typeof input.slide === 'object' && input.slide !== null ? input.slide : {};
  const center = triplet(slide.center, -20, 20, '图案片位置');
  const normal = triplet(slide.normal, -1, 1, '图案片法线');
  const up = triplet(slide.up, -1, 1, '图案片向上方向');
  const halfWidth = number(slide.width, 0.1, 28, '图案片宽度') / 2;
  const halfHeight = number(slide.height, 0.1, 28, '图案片高度') / 2;
  if (!Array.isArray(input.cells) || input.cells.length < 1 || input.cells.length > 32) throw Error('图案格需要 1–32 行');
  const columns = Array.isArray(input.cells[0]) ? input.cells[0].length : 0;
  if (columns < 1 || columns > 32) throw Error('图案格需要 1–32 列');
  const cells = input.cells.map(row => {
    if (!Array.isArray(row) || row.length !== columns) throw Error('图案格每行数量要一致');
    return row.map(cell => triplet(cell, 0, 64, '图案格颜色'));
  });
  const mirror = objects.find(o => o.kind === 'mirror' && o.id === input.mirror);
  if (!mirror) throw Error('图案灯需要指定原有镜片');
  return { point, slide: { center, ...basis(normal, up), halfWidth, halfHeight }, cells, mirror };
}
