const END_LABEL = { sky: '背景（天空色）', surface: '漫反射表面', limit: '到达反射预算上限（旧截断）' };
const REASON_LABEL = {
  'multi-edge': '内部棱角同时碰到两面以上 → 哑光外壳终止',
  edge: '擦过口边或顶点 → 哑光外壳终止',
  back: '从背面撞上镜片 → 哑光外壳',
  rim: '擦到外壳边缘/侧壁 → 哑光外壳'
};

const fmt = p => (p ?? []).map(x => Number(x).toFixed(2)).join(', ');
const swatch = color => {
  const [r, g, b] = color.map(x => Math.round(Math.max(0, Math.min(1, x)) * 255));
  return `rgb(${r}, ${g}, ${b})`;
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function stageNode(s) {
  const li = el('li', `chain-item chain-${s.stage}`);
  const head = el('div', 'chain-head');
  const badge = el('span', `chain-badge badge-${s.stage}`);
  const body = el('div', 'chain-body');

  if (s.stage === 'entry') {
    badge.textContent = '入口';
    body.append(el('strong', null, `正穿开口内部进入「${s.corner}」`), el('span', 'chain-point', fmt(s.point)));
  } else if (s.stage === 'exit') {
    badge.textContent = '出口';
    body.append(el('strong', null, `从开口离开「${s.corner}」，按实际出点与方向续追`), el('span', 'chain-point', fmt(s.point)));
  } else if (s.stage === 'mirror') {
    badge.textContent = `镜面 ${(s.faceIndex ?? 0) + 1}`;
    const title = el('strong', null, `${s.name}${s.kind === 'corner' ? ' · 三角镜片' : ' · 矩形镜片'}`);
    const budget = el('span', 'chain-budget', `本次成功反射，预算 ${s.budgetBefore} → ${s.budgetAfter}（扣 1）`);
    const coat = el('span', 'chain-coat');
    const chip = el('i', 'coat-chip');
    chip.style.background = swatch(s.coating.color);
    coat.append(chip, document.createTextNode(`本面镀层 ${swatch(s.coating.color)} · 反射率 ${s.coating.reflectance}`));
    body.append(title, el('span', 'chain-point', fmt(s.point)), budget, coat);
  } else if (s.stage === 'limit') {
    badge.textContent = '预算尽';
    body.append(
      el('strong', null, `第 ${(s.faceIndex ?? 0) + 1} 张镜片「${s.name}」按旧镜面截断`),
      el('span', 'chain-note', s.note ?? '达到反射预算，显示镜色 ×0.16'),
      el('span', 'chain-point', fmt(s.point))
    );
  } else if (s.stage === 'surface') {
    badge.textContent = '末端';
    const reason = s.part === 'shell' && s.reason ? REASON_LABEL[s.reason] ?? `哑光外壳（${s.reason}）` : null;
    body.append(
      el('strong', null, s.name),
      reason ? el('span', 'chain-note', reason) : el('span', 'chain-note', '漫反射表面'),
      el('span', 'chain-point', fmt(s.point))
    );
  } else {
    badge.textContent = '背景';
    body.append(el('strong', null, '视线离开场景，取天空色'));
  }
  head.append(badge, body);
  li.append(head);
  return li;
}

export function displayPath(node, result) {
  node.replaceChildren();
  node.append(el('h2', null, `像素 (${result.x}, ${result.y})`));
  node.append(el('p', 'chain-end', `${END_LABEL[result.end] ?? result.end} · RGB ${result.rgb.join(', ')}`));

  if (Array.isArray(result.chain) && result.chain.length) {
    const ol = el('ol', 'chain');
    for (const stage of result.chain) ol.append(stageNode(stage));
    node.append(ol);
    return;
  }

  // 兼容旧结果结构
  const steps = el('ol');
  for (const hit of result.path ?? []) {
    const item = el('li');
    item.textContent = `${hit.name} · ${fmt(hit.point)}`;
    steps.append(item);
  }
  node.append(steps);
}
