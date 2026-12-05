const terminal = { sky: '背景', surface: '漫反射表面', limit: '到达反射次数上限', loop: '镜廊闭环' };
const channelName = ['红', '绿', '蓝'];
export function displayPath(node, result) {
  node.replaceChildren();
  const title = document.createElement('h2');
  title.textContent = `像素 (${result.x}, ${result.y})`;
  const end = document.createElement('p');
  end.textContent = `${terminal[result.end]} · RGB ${result.rgb.join(', ')}`;
  node.append(title, end);
  if (result.end === 'loop') {
    const loop = document.createElement('p');
    const infinite = result.loop.infinite.map((flag, ch) => flag ? channelName[ch] : null).filter(Boolean);
    loop.textContent = infinite.length
      ? `闭环长度 ${result.loop.length} · ${infinite.join('、')}通道无有限亮度（每圈不衰减且有正贡献）`
      : `闭环长度 ${result.loop.length} · 各色有限线性亮度，次序 ${result.loop.mirrors.join(' → ')}`;
    node.append(loop);
  }
  const steps = document.createElement('ol');
  for (const hit of result.path) {
    const item = document.createElement('li');
    item.textContent = `${hit.name} · ${hit.point.map(x => x.toFixed(2)).join(', ')}`;
    steps.append(item);
  }
  node.append(steps);
}
