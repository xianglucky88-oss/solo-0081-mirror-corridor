import { CATEGORY_LABELS } from '../optics/aperture.js';
import { displayTrace } from './path-view.js';

const CATEGORY_COLORS = {
  focus: [126, 224, 168],
  background: [74, 110, 168],
  other: [224, 168, 79]
};
const CATEGORY_DOT = { focus: '#7ee0a8', background: '#4a6ea8', other: '#e0a84f' };

const get = id => document.getElementById(id);

function drawCoverageMap(q, marker = null) {
  const canvas = get('ap-map');
  if (!canvas) return;
  const n = q.grid;
  canvas.width = n;
  canvas.height = n;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    const cat = q.categories[q.labels[k]];
    const [r, g, b] = CATEGORY_COLORS[cat] ?? [255, 0, 255];
    // t 沿相机向上：t=1 对应画布顶部，故画布行号为 n-1-j。
    const y = n - 1 - j;
    const p = (y * n + i) * 4;
    image.data[p] = r; image.data[p + 1] = g; image.data[p + 2] = b; image.data[p + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  if (marker) {
    const mx = marker.s * n;
    const my = (1 - marker.t) * n;
    ctx.strokeStyle = '#ff5d7a';
    ctx.lineWidth = Math.max(1, n / 48);
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(2, n / 24), 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx - n / 16, my); ctx.lineTo(mx + n / 16, my);
    ctx.moveTo(mx, my - n / 16); ctx.lineTo(mx, my + n / 16);
    ctx.stroke();
  }
}

function buildFractionRows(q) {
  const box = get('aq-fractions');
  box.replaceChildren();
  for (const cat of q.categories) {
    const frac = q.fractions[cat];
    const row = document.createElement('div');
    row.className = `frac-row frac-${cat}`;
    row.dataset.category = cat;
    const head = document.createElement('div');
    head.className = 'frac-head';
    const name = document.createElement('span');
    name.className = 'frac-name';
    const dot = document.createElement('i');
    dot.className = 'frac-dot';
    dot.style.background = CATEGORY_DOT[cat];
    name.append(dot, document.createTextNode(CATEGORY_LABELS[cat]));
    const value = document.createElement('span');
    value.className = 'frac-value';
    value.textContent = `${frac.toFixed(4)}（${(frac * 100).toFixed(1)}%）`;
    head.append(name, value);
    const track = document.createElement('div');
    track.className = 'frac-track';
    const fill = document.createElement('div');
    fill.className = 'frac-fill';
    fill.style.width = `${(frac * 100).toFixed(2)}%`;
    fill.style.background = CATEGORY_DOT[cat];
    track.append(fill);
    row.append(head, track);
    box.append(row);
  }
}

/** 渲染一次完整孔径点查结果（六项 + 覆盖图 + 中心孔径点光路）。 */
export function showApertureQuery(q) {
  const box = get('aperture-query');
  box.hidden = false;
  get('aq-title').textContent = `孔径点查 · 像素 (${q.x}, ${q.y}) · 孔径边长 ${q.aperture.toFixed(2)} · ${q.samples} 样本`;

  const linear = get('aq-linear');
  linear.replaceChildren();
  linear.append(document.createTextNode('本次成图线性颜色（先平均线性 RGB）：'));
  const codes = document.createElement('span');
  codes.className = 'linear-values';
  q.linear.forEach((v, i) => {
    const code = document.createElement('code');
    code.className = `lin-channel lin-${'rgb'[i]}`;
    code.dataset.channel = ['r', 'g', 'b'][i];
    code.textContent = v.toFixed(4);
    codes.append(code, document.createTextNode(i < 2 ? '  ' : ''));
  });
  linear.append(codes);
  const display = document.createElement('span');
  display.className = 'display-rgb';
  display.textContent = `  原显示变换后 RGB (${q.rgb.join(', ')})`;
  linear.append(display);

  buildFractionRows(q);
  drawCoverageMap(q);

  const sInput = get('ap-s'), tInput = get('ap-t');
  sInput.value = '0.5'; tInput.value = '0.5';
  const center = q.tracePoint(0.5, 0.5);
  displayTrace(get('ap-path'), '孔径中心 (s=0.50, t=0.50) 的实际光路', center);
  get('ap-trace').onclick = () => {
    const s = Math.min(1, Math.max(0, Number(sInput.value)));
    const t = Math.min(1, Math.max(0, Number(tInput.value)));
    if (!Number.isFinite(s) || !Number.isFinite(t)) return;
    const result = q.tracePoint(s, t);
    displayTrace(get('ap-path'), `孔径指定点 (s=${s.toFixed(3)}, t=${t.toFixed(3)}) 的实际光路`, result);
    drawCoverageMap(q, { s, t });
  };
}

export function hideApertureQuery() {
  const box = get('aperture-query');
  if (box) box.hidden = true;
}
