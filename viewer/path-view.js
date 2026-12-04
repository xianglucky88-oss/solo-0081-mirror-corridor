const terminal = { sky: '背景', surface: '漫反射表面', limit: '到达反射次数上限' };
function stepsOf(path) {
  const steps = document.createElement('ol');
  for (const hit of path) {
    const item = document.createElement('li');
    item.textContent = `${hit.name} · ${hit.point.map(x => x.toFixed(2)).join(', ')}`;
    steps.append(item);
  }
  return steps;
}
export function displayPath(node, result) {
  node.replaceChildren();
  const title = document.createElement('h2');
  title.textContent = `像素 (${result.x}, ${result.y})`;
  const end = document.createElement('p');
  end.textContent = `${terminal[result.end]} · RGB ${result.rgb.join(', ')}`;
  node.append(title, end, stepsOf(result.path));
}
export function displayPending(node, info) {
  node.replaceChildren();
  const title = document.createElement('h2');
  title.textContent = `像素 (${info.x}, ${info.y})`;
  const note = document.createElement('p');
  note.textContent = info.started ? `未完成 · ${info.stage} · 已确定 ${info.path.length} 段命中` : '尚未计算 · 下批优先检查';
  const steps = stepsOf(info.path);
  const tail = document.createElement('li');
  tail.textContent = '…后续路径仍待判定';
  steps.append(tail);
  node.append(title, note, steps);
}
