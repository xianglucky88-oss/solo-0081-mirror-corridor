import { aperturePixelLinear } from '../optics/aperture.js';
import { toDisplay } from '../optics/color.js';

const yieldToEventLoop = () => new Promise(resolve => setTimeout(resolve, 0));

/**
 * 逐行（分块）执行有限孔径成图，避免长时间阻塞 UI；每完成一块回调一次以便
 * 渐进绘制。返回与 optics/render.js 同构的帧对象（含线性均值数组）。
 * token.cancelled 置真后尽快中止并返回 null。
 */
export async function renderApertureProgressive(scene, camera, lock, width, height, depth, aperture, grid, callbacks = {}) {
  const { onChunk, token, chunkRows = 6 } = callbacks;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const linear = new Float64Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const avg = aperturePixelLinear(scene, camera, lock, x, y, width, height, depth, aperture, grid);
      const i = (y * width + x) * 4;
      const li = (y * width + x) * 3;
      linear[li] = avg[0]; linear[li + 1] = avg[1]; linear[li + 2] = avg[2];
      pixels[i] = toDisplay(avg[0]);
      pixels[i + 1] = toDisplay(avg[1]);
      pixels[i + 2] = toDisplay(avg[2]);
      pixels[i + 3] = 255;
    }
    if ((y + 1) % chunkRows === 0 || y === height - 1) {
      onChunk?.({ width, height, pixels, linear, rowsDone: y + 1 });
      await yieldToEventLoop();
      if (token?.cancelled) return null;
    }
  }
  return { width, height, pixels, linear, aperture, grid, depth, mode: 'aperture' };
}
