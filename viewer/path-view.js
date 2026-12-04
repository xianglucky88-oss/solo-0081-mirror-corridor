const terminal = { sky: '背景', surface: '漫反射表面', limit: '到达反射次数上限', invalid: '镜背/镜面无效方向' };
const linear = c => `[${c.map(v => v.toFixed(4)).join(', ')}]`;

function scatterText(step) {
  const s = step.scatter;
  if (!s) return '';
  if (s.roughness === 0) return ' · 理想反射';
  const valid = s.valid ? '' : ' · 无效方向（份额记零）';
  return ` · 粗糙度 ${s.roughness}，偏角 ${s.deltaDeg.toFixed(2)}°/${(s.thetaMaxDeg).toFixed(1)}°，方位 ${s.phiDeg.toFixed(0)}°（${s.label}），份额 ${s.share.toFixed(2)}${valid}`;
}

export function displayPath(node, result) {
  node.replaceChildren();
  const title = document.createElement('h2');
  title.textContent = `像素 (${result.x}, ${result.y})`;
  const end = document.createElement('p');
  end.textContent = `${terminal[result.end] ?? result.end} · 显示 RGB ${result.rgb.join(', ')}`;
  const linearLine = document.createElement('p');
  linearLine.className = 'linear';
  linearLine.textContent = `合并后线性 RGB ${linear(result.color)} · 共 ${result.routeCount} 条光路，有效角域份额 ${result.angularValid.toFixed(3)}`;
  const steps = document.createElement('ol');
  const selected = result.selected ?? { chain: result.path, contribution: result.color };
  for (const hit of selected.chain) {
    const item = document.createElement('li');
    item.textContent = `${hit.name} · 距 ${hit.distance?.toFixed(2) ?? '—'} · 点 (${hit.point.map(x => x.toFixed(2)).join(', ')})${scatterText(hit)}`;
    steps.append(item);
  }
  const contribution = document.createElement('p');
  contribution.className = 'contribution';
  contribution.textContent = `选中光路 #${result.selectedId} 的线性贡献 ${linear(selected.contribution)}（终止：${terminal[selected.end] ?? selected.end}）`;
  node.append(title, end, linearLine, steps, contribution);

  if (Array.isArray(result.routes) && result.routes.length > 1) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = `全部 ${result.routes.length} 条实际光路与线性贡献`;
    const table = document.createElement('table');
    const head = document.createElement('tr');
    for (const h of ['#', '终止', '命中', '角域份额', '线性贡献']) {
      const th = document.createElement('th');
      th.textContent = h;
      head.append(th);
    }
    table.append(head);
    for (const route of result.routes) {
      const row = document.createElement('tr');
      if (route.id === result.selectedId) row.className = 'selected-route';
      const cells = [
        String(route.id),
        terminal[route.end] ?? route.end,
        route.terminal === 'sky' ? '天空' : route.terminal,
        route.angularWeight.toFixed(3),
        linear(route.contribution)
      ];
      for (const text of cells) {
        const td = document.createElement('td');
        td.textContent = text;
        row.append(td);
      }
      table.append(row);
    }
    details.append(summary, table);
    node.append(details);
  }
}
