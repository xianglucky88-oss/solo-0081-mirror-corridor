const terminal = { sky: '背景', surface: '漫反射表面', limit: '到达反射次数上限' };
export function displayPath(node, result) {
  node.replaceChildren();
  const title = document.createElement('h2');
  title.textContent = `像素 (${result.x}, ${result.y})`;
  const end = document.createElement('p');
  end.textContent = `${terminal[result.end]} · RGB ${result.rgb.join(', ')}`;
  const steps = document.createElement('ol');
  for (const hit of result.path) {
    const item = document.createElement('li');
    item.textContent = `${hit.name} · ${hit.point.map(x => x.toFixed(2)).join(', ')}`;
    steps.append(item);
  }
  node.append(title, end, steps);
}
