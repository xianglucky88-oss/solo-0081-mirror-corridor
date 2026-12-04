import { studio } from '../optics/demo.js';
import { createScene } from '../optics/scene.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { lockFocus } from '../optics/focus.js';
import { apertureQuery } from '../optics/aperture.js';
import { createFocusGallery } from '../optics/focus-scene.js';
import { paint, pixelAt, drawFocusReticle, projectLockPixel } from './canvas.js';
import { parameters } from './parameters.js';
import { displayPath } from './path-view.js';
import { showApertureQuery, hideApertureQuery } from './aperture-panel.js';
import { renderApertureProgressive } from './aperture-render.js';
import { loadScene } from './import.js';
import { exportCanvas } from './download.js';

const get = id => document.getElementById(id);
const canvas = get('frame'), form = get('camera');
const VW = 276, VH = 174;

const LOCK_REASONS = {
  'no-selection': '尚未选择对焦点与镜路',
  'bad-point': '对焦点坐标无效',
  'bad-path': '镜路数据无效',
  'bad-path-mirror': '镜路引用了不存在或非镜片的对象',
  'no-target-panel': '对焦平板不存在或不是平板',
  'point-off-panel': '对焦点不在所选平板的有限片内',
  'virtual-behind-camera': '对焦点的虚像位于相机后方，不能锁焦',
  'virtual-at-eye': '虚像与眼点重合，方向退化',
  'central-missed-scene': '孔径中心视线未能在反射预算内顺次从这些有限镜片正面到达该点（遮挡、镜缘或镜背）',
  'reflection-budget': '中央镜路超出当前反射次数预算',
  'chain-mismatch': '中央视线的实际命中次序与给定有序镜路不一致',
  'wrong-terminal': '中央视线最终没有到达指定对焦平板',
  'point-not-reached': '中央视线到达的位置不是所选对焦点'
};

let scene = createScene(studio);
let screenshot = null;
let viewpoint = null;
let currentLock = null;
let currentDepth = 4;
let cameraOverride = null;
let apertureSize = 0;
let focusSelection = null; // { panelId, point:[x,y,z], mirrors:[id...] }
let pathIds = [];
let pickArmed = false;
let lastQuery = null; // { x, y }
let renderSeq = 0;
let activeToken = null;
let debounceTimer = null;

const apertureInput = get('aperture-size');
const apertureValue = get('aperture-value');
const pickButton = get('pick-focus');
const focusTarget = get('focus-target');
const panelSelect = get('panel-select');
const mirrorSelect = get('mirror-select');
const mirrorPath = get('mirror-path');
const lockStatus = get('lock-status');
const pathBox = get('path');
const errorBox = get('error');

function currentCameraAndDepth() {
  const { camera, depth } = parameters(form);
  return { camera: cameraOverride ?? camera, depth };
}

function setError(message) { errorBox.textContent = message || ''; }

function setLockStatus(lock) {
  if (lock?.locked) {
    const route = lock.selection.mirrors.length ? lock.selection.mirrors.join(' → ') : '空镜路（直看）';
    lockStatus.dataset.locked = 'true';
    lockStatus.textContent = `已锁焦：${route} → ${lock.selection.panelId}；虚像光轴纵深 ${lock.axisDepth.toFixed(2)}。换机位或挪动镜片后会自动重新判断。`;
  } else {
    lockStatus.dataset.locked = 'false';
    lockStatus.textContent = `失焦：${LOCK_REASONS[lock?.reason] ?? '未满足锁焦条件'}。`;
  }
}

function updateFocusTargetText() {
  if (focusSelection) {
    const route = pathIds.length ? pathIds.join(' → ') : '空镜路（直看）';
    focusTarget.dataset.has = 'true';
    focusTarget.textContent = `对焦点：${focusSelection.panelId} @ (${focusSelection.point.map(x => x.toFixed(2)).join(', ')})；镜路 ${route}`;
  } else {
    focusTarget.dataset.has = 'false';
    focusTarget.textContent = '未选择对焦点：可点画布中的平板影像，或从下方选择平板中心。';
  }
}

function populateSelects() {
  const prevMirror = mirrorSelect.value;
  const prevPanel = panelSelect.value;
  mirrorSelect.replaceChildren();
  const mirrors = scene.objects.filter(o => o.kind === 'mirror');
  for (const o of mirrors) {
    const opt = document.createElement('option');
    opt.value = o.id; opt.textContent = `镜片：${o.id}`;
    mirrorSelect.append(opt);
  }
  if (!mirrors.length) {
    const opt = document.createElement('option');
    opt.value = ''; opt.textContent = '（场景中没有镜片）';
    mirrorSelect.append(opt);
  }
  panelSelect.replaceChildren();
  for (const o of scene.objects.filter(o => o.kind === 'panel')) {
    const opt = document.createElement('option');
    opt.value = o.id; opt.textContent = `平板：${o.id}`;
    panelSelect.append(opt);
  }
  if ([...mirrorSelect.options].some(o => o.value === prevMirror)) mirrorSelect.value = prevMirror;
  if ([...panelSelect.options].some(o => o.value === prevPanel)) panelSelect.value = prevPanel;
}

function renderPathEditor() {
  mirrorPath.replaceChildren();
  pathIds.forEach((id, i) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'mirror-name';
    name.textContent = `${i + 1}. ${id}`;
    const ops = document.createElement('span');
    ops.className = 'path-ops';
    const defs = [
      ['up', '↑', i === 0, '上移'],
      ['down', '↓', i === pathIds.length - 1, '下移'],
      ['remove', '✕', false, '移除']
    ];
    for (const [act, label, disabled, title] of defs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mini';
      btn.textContent = label;
      btn.title = title;
      btn.dataset.act = act;
      btn.dataset.i = String(i);
      btn.disabled = disabled;
      ops.append(btn);
    }
    li.append(name, ops);
    mirrorPath.append(li);
  });
}

function syncSelectionMirrors() {
  if (focusSelection) focusSelection.mirrors = [...pathIds];
}

function syncPickButton() {
  pickButton.setAttribute('aria-pressed', String(pickArmed));
  pickButton.classList.toggle('armed', pickArmed);
  pickButton.textContent = pickArmed ? '选点中：点击画布上的平板影像（再点此按钮取消）' : '点选平板对焦点';
  canvas.classList.toggle('picking', pickArmed);
}

function pinholeInspect(x, y) {
  return inspect(scene, viewpoint, { width: VW, height: VH, depth: currentDepth }, x, y);
}

function inspectAndQuery(x, y) {
  lastQuery = { x, y };
  const pinResult = pinholeInspect(x, y);
  displayPath(pathBox, pinResult);
  if (apertureSize > 0 && currentLock?.locked) {
    try {
      const q = apertureQuery(scene, viewpoint, currentLock, x, y, VW, VH, currentDepth, { aperture: apertureSize });
      showApertureQuery(q);
    } catch (error) {
      setError(error.message);
      hideApertureQuery();
    }
  } else {
    hideApertureQuery();
  }
}

function pickFocusAt(x, y) {
  const result = pinholeInspect(x, y);
  const terminal = result.path[result.path.length - 1];
  if (!terminal || terminal.kind !== 'panel') {
    setError('该像素的中心光线没有以平板结束：请点击镜中展牌影像（经镜路后到达的平板），或直接点击平板表面。');
    return;
  }
  focusSelection = {
    panelId: terminal.name,
    point: [...terminal.point],
    mirrors: result.path.filter(e => e.kind === 'mirror').map(e => e.name)
  };
  pathIds = [...focusSelection.mirrors];
  pickArmed = false;
  syncPickButton();
  populateSelects();
  renderPathEditor();
  updateFocusTargetText();
  setError('');
  lastQuery = { x, y };
  redraw();
}

async function redraw() {
  const seq = ++renderSeq;
  if (activeToken) activeToken.cancelled = true;
  const token = { cancelled: false };
  activeToken = token;
  setError('');
  let camera, depth;
  try {
    ({ camera, depth } = currentCameraAndDepth());
  } catch (error) {
    setError(error.message);
    return;
  }
  viewpoint = camera;
  currentDepth = depth;
  apertureSize = Number(apertureInput.value);
  apertureValue.textContent = apertureSize.toFixed(2);

  currentLock = focusSelection ? lockFocus(scene, camera, focusSelection, depth) : null;
  setLockStatus(currentLock);

  const pin = render(scene, camera, VW, VH, depth);
  if (seq !== renderSeq) return;

  if (apertureSize > 0 && currentLock?.locked) {
    get('summary').textContent = `有限孔径 ${apertureSize.toFixed(2)} · 36 样本/像素分层采样 · 正在渲染…`;
    const frame = await renderApertureProgressive(scene, camera, currentLock, VW, VH, depth, apertureSize, 6, {
      token,
      chunkRows: 6,
      onChunk: f => {
        if (seq !== renderSeq) return;
        paint(canvas, f);
        drawFocusReticle(canvas, camera, currentLock, VW, VH);
      }
    });
    if (!frame || seq !== renderSeq) return;
    screenshot = frame;
    paint(canvas, frame);
    drawFocusReticle(canvas, camera, currentLock, VW, VH);
    const route = pathIds.length ? pathIds.join(' → ') : '直看';
    get('summary').textContent = `有限孔径 ${apertureSize.toFixed(2)} · 已锁焦（${route}→${focusSelection.panelId}）· 经镜面 ${pin.counts.reflected} 像素 · 到达上限 ${pin.counts.limit} 像素`;
  } else {
    screenshot = pin;
    paint(canvas, pin);
    if (currentLock?.locked) drawFocusReticle(canvas, camera, currentLock, VW, VH);
    const reason = apertureSize > 0 && focusSelection && !currentLock?.locked ? ' · 未锁焦，孔径暂不生效（沿用针孔）' : '';
    get('summary').textContent = `针孔预览 · 经镜面 ${pin.counts.reflected} 像素 · 到达上限 ${pin.counts.limit} 像素${reason}`;
  }

  if (lastQuery) inspectAndQuery(lastQuery.x, lastQuery.y);
}

function scheduleRedraw() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => { redraw(); }, 120);
}

// --- 事件绑定 ---------------------------------------------------------------
form.onchange = () => {
  if (!form.reportValidity()) return;
  cameraOverride = null; // 动环视/视场/预算后回到表单相机，锁焦随之重新判断
  redraw();
};
apertureInput.addEventListener('input', scheduleRedraw);

pickButton.onclick = () => {
  pickArmed = !pickArmed;
  syncPickButton();
};

canvas.onclick = event => {
  const [x, y] = pixelAt(event, canvas);
  if (x < 0 || x >= VW || y < 0 || y >= VH) return;
  if (pickArmed) pickFocusAt(x, y);
  else inspectAndQuery(x, y);
};

get('center').onclick = () => {
  if (pickArmed) { pickFocusAt(Math.floor(VW / 2), Math.floor(VH / 2)); return; }
  inspectAndQuery(Math.floor(VW / 2), Math.floor(VH / 2));
};

get('export').onclick = () => exportCanvas(canvas);

get('mirror-add').onclick = () => {
  const id = mirrorSelect.value;
  if (!id) return;
  pathIds.push(id);
  syncSelectionMirrors();
  renderPathEditor();
  redraw();
};
get('mirror-clear').onclick = () => {
  pathIds = [];
  syncSelectionMirrors();
  renderPathEditor();
  redraw();
};
mirrorPath.addEventListener('click', event => {
  const btn = event.target.closest('button[data-act]');
  if (!btn) return;
  const i = Number(btn.dataset.i);
  const act = btn.dataset.act;
  if (act === 'up' && i > 0) { [pathIds[i - 1], pathIds[i]] = [pathIds[i], pathIds[i - 1]]; }
  else if (act === 'down' && i < pathIds.length - 1) { [pathIds[i + 1], pathIds[i]] = [pathIds[i], pathIds[i + 1]]; }
  else if (act === 'remove') { pathIds.splice(i, 1); }
  else return;
  syncSelectionMirrors();
  renderPathEditor();
  redraw();
});

get('panel-set').onclick = () => {
  const id = panelSelect.value;
  const panel = scene.objects.find(o => o.id === id && o.kind === 'panel');
  if (!panel) { setError('请选择一块平板。'); return; }
  focusSelection = { panelId: id, point: [...panel.center], mirrors: [...pathIds] };
  updateFocusTargetText();
  redraw();
};

get('load-gallery').onclick = () => {
  const gallery = createFocusGallery({});
  scene = createScene(gallery.input);
  cameraOverride = gallery.camera;
  apertureSize = gallery.aperture;
  apertureInput.value = String(gallery.aperture);
  focusSelection = { ...gallery.selection, point: [...gallery.selection.point], mirrors: [...gallery.selection.mirrors] };
  pathIds = [...gallery.selection.mirrors];
  pickArmed = false;
  syncPickButton();
  lastQuery = null;
  hideApertureQuery();
  pathBox.replaceChildren();
  setError('');
  populateSelects();
  renderPathEditor();
  updateFocusTargetText();
  redraw().then(() => {
    if (!currentLock?.locked) return;
    const p = projectLockPixel(viewpoint, currentLock, VW, VH);
    if (p) inspectAndQuery(Math.round(p.indexX), Math.round(p.indexY));
  });
};

get('import').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  setError('');
  try {
    const loaded = await loadScene(file);
    scene = loaded;
    cameraOverride = null;
    focusSelection = null;
    pathIds = [];
    pickArmed = false;
    lastQuery = null;
    syncPickButton();
    hideApertureQuery();
    pathBox.replaceChildren();
    form.reset();
    populateSelects();
    renderPathEditor();
    updateFocusTargetText();
    redraw();
  } catch (error) {
    setError(error.message);
  }
  event.target.value = '';
};

get('restore').onclick = () => {
  scene = createScene(studio);
  cameraOverride = null;
  focusSelection = null;
  pathIds = [];
  pickArmed = false;
  lastQuery = null;
  apertureSize = 0;
  apertureInput.value = '0';
  form.reset();
  syncPickButton();
  hideApertureQuery();
  pathBox.replaceChildren();
  setError('');
  populateSelects();
  renderPathEditor();
  updateFocusTargetText();
  redraw();
};

populateSelects();
renderPathEditor();
updateFocusTargetText();
setLockStatus(null);
redraw();
