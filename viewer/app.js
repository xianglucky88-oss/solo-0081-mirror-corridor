import { studio } from '../optics/demo.js';
import { createScene } from '../optics/scene.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { createQuotaRender } from '../optics/quota.js';
import { paint, pixelAt } from './canvas.js';
import { parameters } from './parameters.js';
import { displayPath, displayPending } from './path-view.js';
import { loadScene } from './import.js';
import { exportCanvas } from './download.js';
const get = id => document.getElementById(id);
const canvas = get('frame'), form = get('camera'), quotaOn = get('quota-on'), budgetInput = get('quota-budget');
const WIDTH = 276, HEIGHT = 174;
let scene = createScene(studio), screenshot, viewpoint, session = null, picked = null;
function budget() {
  const value = Number(budgetInput.value);
  if (!Number.isInteger(value) || value < 1) throw Error('每批求交次数至少为 1');
  return value;
}
function refreshExport() {
  get('export').disabled = Boolean(session && !session.complete);
  get('export').title = session && !session.complete ? '限额模式出完整幅后才能导出' : '';
}
function summarize() {
  get('summary').textContent = session
    ? `限额模式 · 已完成 ${session.done}/${session.total} 像素 · 经镜面 ${session.counts.reflected} · 到达上限 ${session.counts.limit} · 累计求交 ${session.spent} 次`
    : `经镜面 ${screenshot.counts.reflected} 像素 · 到达上限 ${screenshot.counts.limit} 像素`;
}
function redraw() {
  const { camera, depth } = parameters(form);
  viewpoint = camera;
  picked = null;
  if (quotaOn.checked) {
    session = createQuotaRender(scene, camera, WIDTH, HEIGHT, depth);
    paint(canvas, session);
  } else {
    session = null;
    screenshot = render(scene, camera, WIDTH, HEIGHT, depth);
    paint(canvas, screenshot);
  }
  summarize();
  refreshExport();
  get('path').textContent = '点选画面，查看该像素的光线。';
}
function showPicked() {
  if (!picked) return;
  const [x, y] = picked;
  if (session) {
    const info = session.pixelInfo(x, y);
    if (info.done) displayPath(get('path'), info);
    else displayPending(get('path'), info);
  } else displayPath(get('path'), inspect(scene, viewpoint, screenshot, x, y));
}
form.onchange = () => { if (form.reportValidity()) redraw(); };
quotaOn.onchange = () => redraw();
get('advance').onclick = () => {
  if (!session) return;
  try {
    session.runBatch(budget());
    get('error').textContent = '';
    paint(canvas, session);
    summarize();
    refreshExport();
    showPicked();
  } catch (error) { get('error').textContent = error.message; }
};
canvas.onclick = event => {
  const [x, y] = pixelAt(event, canvas);
  if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) return;
  picked = [x, y];
  if (session) session.prioritize(x, y);
  showPicked();
};
get('center').onclick = () => {
  picked = [Math.floor(WIDTH / 2), Math.floor(HEIGHT / 2)];
  if (session) session.prioritize(...picked);
  showPicked();
};
get('import').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  get('error').textContent = '';
  try { const loaded = await loadScene(file); form.reset(); scene = loaded; redraw(); }
  catch (error) { get('error').textContent = error.message; }
  event.target.value = '';
};
get('restore').onclick = () => { scene = createScene(studio); get('error').textContent = ''; form.reset(); redraw(); };
get('export').onclick = () => {
  if (session && !session.complete) { get('error').textContent = '限额模式尚未出完整幅，不能导出'; return; }
  exportCanvas(canvas);
};
redraw();
