import { dot } from '../optics/vector.js';

export function paint(canvas, frame) {
  canvas.width = frame.width;
  canvas.height = frame.height;
  canvas.getContext('2d').putImageData(new ImageData(frame.pixels, frame.width, frame.height), 0, 0);
}

export function pixelAt(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  return [Math.floor((event.clientX - rect.left) * canvas.width / rect.width), Math.floor((event.clientY - rect.top) * canvas.height / rect.height)];
}

/** 把锁焦中央视线方向投影回画幅，返回像素索引坐标（浮点）与画布中心坐标。 */
export function projectLockPixel(camera, lock, width, height) {
  if (!lock?.locked) return null;
  const d = lock.direction;
  const z = dot(d, camera.forward);
  if (!(z > 0)) return null;
  const u = dot(d, camera.right) / z;
  const v = dot(d, camera.up) / z;
  const px = ((u / (camera.tangent * width / height) + 1) / 2) * width - 0.5;
  const py = (1 - v / camera.tangent) / 2 * height - 0.5;
  return { indexX: px, indexY: py, x: px + 0.5, y: py + 0.5 };
}

/**
 * 在主画布上标出锁焦中央视线对应的像素位置（把锁焦方向投影回画幅）。
 * 坐标使用画布 backing store 像素，与 putImageData 同尺度。
 */
export function drawFocusReticle(canvas, camera, lock, width, height) {
  const p = projectLockPixel(camera, lock, width, height);
  if (!p) return;
  const { x: cx, y: cy } = p;
  if (cx < 0 || cy < 0 || cx > width || cy > height) return;
  const ctx = canvas.getContext('2d');
  const r = Math.max(7, Math.min(width, height) * 0.05);
  ctx.save();
  ctx.strokeStyle = 'rgba(126, 224, 168, 0.95)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - r - 5, cy); ctx.lineTo(cx - r + 2, cy);
  ctx.moveTo(cx + r - 2, cy); ctx.lineTo(cx + r + 5, cy);
  ctx.moveTo(cx, cy - r - 5); ctx.lineTo(cx, cy - r + 2);
  ctx.moveTo(cx, cy + r - 2); ctx.lineTo(cx, cy + r + 5);
  ctx.stroke();
  ctx.fillStyle = 'rgba(126, 224, 168, 0.95)';
  ctx.font = `${Math.max(10, Math.round(height * 0.07))}px system-ui`;
  ctx.fillText('锁焦', cx + r + 4, cy - r - 2);
  ctx.restore();
}
