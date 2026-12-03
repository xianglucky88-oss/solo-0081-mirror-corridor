import { camera } from './camera.js';
export function orbit(azimuth, elevation, fov) {
  const angle = Math.PI * azimuth / 180;
  return camera([Math.sin(angle) * 5.6, elevation, Math.cos(angle) * 5.6], [0, 0, 0], fov);
}
