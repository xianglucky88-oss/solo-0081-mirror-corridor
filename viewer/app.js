import { studio } from '../optics/demo.js';
import { cornerStudio, cornerView } from '../optics/corner-scene.js';
import { createScene } from '../optics/scene.js';
import { render } from '../optics/render.js';
import { inspect } from '../optics/inspect.js';
import { projectPoint } from '../optics/project.js';
import { paint, pixelAt } from './canvas.js';
import { parameters } from './parameters.js';
import { displayPath } from './path-view.js';
import { loadScene } from './import.js';
import { exportCanvas } from './download.js';

const get = id => document.getElementById(id);
const canvas = get('frame'), form = get('camera'), svg = get('markers');
const SVG_NS = 'http://www.w3.org/2000/svg';
// 与 tools/corner-checks.js 09 项同一核对像素：推荐机位下的三次反射→返回遮片链路
const SHOWCASE_PIXEL = { x: 126, y: 76 };
let scene = createScene(studio), screenshot, viewpoint;

function clearMarkers() { svg.replaceChildren(); }

function drawMarkers(result) {
  clearMarkers();
  svg.setAttribute('viewBox', `0 0 ${screenshot.width} ${screenshot.height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  const glyph = { entry: '入', exit: '出', limit: '尽', surface: '末' };
  for (const stage of result.chain ?? []) {
    if (!stage.point) continue;
    const p = projectPoint(viewpoint, stage.point, screenshot.width, screenshot.height);
    if (!p?.visible) continue;
    const group = document.createElementNS(SVG_NS, 'g');
    group.setAttribute('class', `mk mk-${stage.stage}`);
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', p.x); circle.setAttribute('cy', p.y); circle.setAttribute('r', 6);
    const text = document.createElementNS(SVG_NS, 'text');
    text.setAttribute('x', p.x); text.setAttribute('y', p.y + 3.2);
    text.textContent = stage.stage === 'mirror' ? String((stage.faceIndex ?? 0) + 1) : (glyph[stage.stage] ?? '·');
    group.append(circle, text);
    svg.append(group);
  }
}

function showPixel(x, y) {
  const result = inspect(scene, viewpoint, screenshot, x, y);
  displayPath(get('path'), result);
  drawMarkers(result);
}

function redraw() {
  const { camera, depth } = parameters(form);
  screenshot = render(scene, camera, 276, 174, depth);
  viewpoint = camera;
  paint(canvas, screenshot);
  clearMarkers();
  get('summary').textContent = `经镜面 ${screenshot.counts.reflected} 像素 · 到达上限 ${screenshot.counts.limit} 像素`;
  get('path').textContent = '点选画面，查看该像素的光线。';
}
form.onchange = () => { if (form.reportValidity()) redraw(); };
canvas.onclick = event => {
  const [x, y] = pixelAt(event, canvas);
  if (x >= 0 && x < screenshot.width && y >= 0 && y < screenshot.height) showPixel(x, y);
};
get('center').onclick = () => showPixel(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2));
get('import').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  get('error').textContent = '';
  try {
    const loaded = await loadScene(file); // createScene 抛错时 scene 保持上一次成功导入的场景
    form.reset();
    scene = loaded;
    redraw();
  } catch (error) {
    get('error').textContent = error.message;
  }
  event.target.value = '';
};
get('corner').onclick = () => {
  get('error').textContent = '';
  scene = createScene(cornerStudio);
  form.elements.azimuth.value = cornerView.azimuth;
  form.elements.elevation.value = cornerView.elevation;
  form.elements.fov.value = cornerView.fov;
  form.elements.depth.value = cornerView.depth;
  redraw();
  showPixel(SHOWCASE_PIXEL.x, SHOWCASE_PIXEL.y);
};
get('restore').onclick = () => {
  scene = createScene(studio);
  get('error').textContent = '';
  form.reset();
  redraw();
};
get('export').onclick = () => exportCanvas(canvas);
redraw();
