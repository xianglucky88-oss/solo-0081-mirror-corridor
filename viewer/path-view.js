const terminal = { sky: '背景', surface: '漫反射表面', limit: '到达反射次数上限' };
const fixed = v => v.map(x => x.toFixed(2)).join(', ');
export function displayPath(node, result) {
  node.replaceChildren();
  const title = document.createElement('h2');
  title.textContent = `像素 (${result.x}, ${result.y})`;
  const end = document.createElement('p');
  end.textContent = `${terminal[result.end]} · RGB ${result.rgb.join(', ')}`;
  const steps = document.createElement('ol');
  for (const hit of result.path) {
    const item = document.createElement('li');
    item.textContent = `${hit.name} · ${fixed(hit.point)}`;
    steps.append(item);
  }
  node.append(title, end, steps);
  if (result.pattern) {
    const line = document.createElement('p');
    const p = result.pattern;
    line.textContent = p.lit
      ? `图案灯 · 第 ${p.cell[0] + 1} 行第 ${p.cell[1] + 1} 列 · 折点 (${fixed(p.point)}) · 灯→镜 (${fixed(p.lightToMirror)}) · 镜→面 (${fixed(p.mirrorToPoint)}) · 折线长 ${p.distance.toFixed(2)}`
      : `图案灯未上色：${p.reason}`;
    node.append(line);
  }
}
