import { createScene } from '../optics/scene.js';
export const MAX_SCENE_BYTES = 256 * 1024;

// 解析并校验场景；createScene 抛错时调用方必须保留上一次成功导入的场景
export function loadSceneText(text) {
  let data;
  try { data = JSON.parse(text); }
  catch { throw Error('场景文件不是合法的 JSON'); }
  return createScene(data);
}

export async function loadScene(file) {
  if (file.size > MAX_SCENE_BYTES) throw Error('场景文件不得超过 256 KiB');
  return loadSceneText(await file.text());
}
