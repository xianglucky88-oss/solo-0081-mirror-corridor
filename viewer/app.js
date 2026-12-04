import { studio } from '../optics/demo.js';
import { createScene } from '../optics/scene.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { paint, pixelAt } from './canvas.js';
import { parameters } from './parameters.js';
import { displayPath } from './path-view.js';
import { loadScene } from './import.js';
import { exportCanvas } from './download.js';
const get = id => document.getElementById(id);
const canvas = get('frame'), form = get('camera');
let scene = createScene(studio), screenshot, viewpoint;
function redraw() {
  const { camera, depth } = parameters(form);
  try {
    screenshot = render(scene, camera, 276, 174, depth);
    viewpoint = camera;
    paint(canvas, screenshot);
    get('summary').textContent = `经镜面 ${screenshot.counts.reflected} 像素 · 到达上限 ${screenshot.counts.limit} 像素`;
    get('path').textContent = '点选画面，查看该像素的光线；粗糙镜会展开为多条带线性份额的光路。';
  } catch (error) {
    get('error').textContent = error.message;
  }
}
form.onchange = () => { if (form.reportValidity()) redraw(); };
canvas.onclick = event => {
  if (!screenshot) return;
  const [x, y] = pixelAt(event, canvas);
  if (x >= 0 && x < screenshot.width && y >= 0 && y < screenshot.height) {
    try { displayPath(get('path'), inspect(scene, viewpoint, screenshot, x, y)); }
    catch (error) { get('error').textContent = error.message; }
  }
};
get('center').onclick = () => {
  try { displayPath(get('path'), inspect(scene, viewpoint, screenshot, Math.floor(canvas.width / 2), Math.floor(canvas.height / 2))); }
  catch (error) { get('error').textContent = error.message; }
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
get('export').onclick = () => exportCanvas(canvas);
redraw();
