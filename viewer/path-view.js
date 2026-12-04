const terminal = { sky: '背景', surface: '漫反射表面', limit: '到达反射次数上限' };

function terminalText(result) {
  return terminal[result.end] ?? result.end;
}

function buildPathList(result) {
  const steps = document.createElement('ol');
  steps.className = 'path-steps';
  for (const hit of result.path ?? []) {
    const item = document.createElement('li');
    const uv = hit.uv ? ` · 片内 (${hit.uv[0].toFixed(2)}, ${hit.uv[1].toFixed(2)})` : '';
    item.textContent = `${hit.name} · ${hit.point.map(x => x.toFixed(2)).join(', ')}${uv}`;
    steps.append(item);
  }
  return steps;
}

/** 原像素点查面板（inspect 结果）。 */
export function displayPath(node, result) {
  node.replaceChildren();
  const title = document.createElement('h2');
  title.textContent = `像素 (${result.x}, ${result.y})`;
  const end = document.createElement('p');
  end.className = 'path-end';
  end.textContent = `${terminalText(result)} · 显示 RGB ${result.rgb.join(', ')}`;
  node.append(title, end, buildPathList(result));
}

/** 通用光路面板：用于孔径上指定点的实际光路追查。 */
export function displayTrace(node, titleText, result, extraLines = []) {
  node.replaceChildren();
  const title = document.createElement('h3');
  title.className = 'trace-title';
  title.textContent = titleText;
  const end = document.createElement('p');
  end.className = 'path-end';
  const category = result.category ? ` · 结局分类：${result.category}` : '';
  end.textContent = `${terminalText(result)}${category} · 显示 RGB ${(result.rgb ?? []).join(', ')}`;
  node.append(title, end);
  for (const line of extraLines) {
    const p = document.createElement('p');
    p.className = 'trace-extra';
    p.textContent = line;
    node.append(p);
  }
  node.append(buildPathList(result));
}
