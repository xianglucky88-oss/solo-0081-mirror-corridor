import { createScene } from '../optics/scene.js';
export async function loadScene(file) {
  if (file.size > 256 * 1024) throw Error('场景文件不得超过 256 KiB');
  return createScene(JSON.parse(await file.text()));
}
