const terminal = { sky: '背景', surface: '漫反射表面', limit: '到达反射次数上限（显示实际命中面的镜面余色）' };
const faceLabel = { front: '正面', back: '背面' };

function lightChain(node, direct) {
  const box = document.createElement('div');
  box.className = 'light-chain';
  const title = document.createElement('p');
  title.className = 'chain-title';
  title.textContent = `终点直射灯段 · 合计透光 ${direct.transmission.toFixed(3)}` + (direct.blocked ? ' · 已被遮断' : '');
  box.append(title);
  if (!direct.chain.length) {
    const empty = document.createElement('p');
    empty.textContent = '灯段内没有物件，直射光无衰减；环境底亮保持 0.20。';
    box.append(empty);
  }
  for (const item of direct.chain) {
    const row = document.createElement('p');
    const side = item.face ? `（从灯侧入射：${faceLabel[item.face] ?? item.face}）` : '';
    const effect = item.action === 'block'
      ? '遮断直射光'
      : item.action === 'attenuate'
        ? `透光比例 ×${Number(item.transmission).toFixed(2)}`
        : `全通 ×${Number(item.transmission).toFixed(2)}`;
    row.textContent = `· ${item.name}${side}：${effect}`;
    box.append(row);
  }
  const base = document.createElement('p');
  base.className = 'chain-base';
  base.textContent = `环境底亮 ${direct.ambient.toFixed(2)} 不随镀层改变`;
  box.append(base);
  node.append(box);
}

export function displayPath(node, result) {
  node.replaceChildren();
  const title = document.createElement('h2');
  title.textContent = `像素 (${result.x}, ${result.y})`;
  const end = document.createElement('p');
  const lastFace = result.path.length ? result.path[result.path.length - 1].face : null;
  end.textContent = `${terminal[result.end]}${result.end === 'limit' && lastFace ? ` · 命中${faceLabel[lastFace] ?? lastFace}` : ''} · RGB ${result.rgb.join(', ')}`;
  const steps = document.createElement('ol');
  for (const hit of result.path) {
    const item = document.createElement('li');
    const side = hit.face ? `[${faceLabel[hit.face] ?? hit.face}镀层] ` : '';
    item.textContent = `${side}${hit.name} · ${hit.point.map(x => x.toFixed(2)).join(', ')}`;
    steps.append(item);
  }
  node.append(title, end, steps);
  if (result.direct) lightChain(node, result.direct);
}
