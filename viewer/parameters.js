import { orbit } from '../optics/orbit.js';
export function parameters(form) {
  const data = new FormData(form);
  return {
    camera: orbit(Number(data.get('azimuth')), Number(data.get('elevation')), Number(data.get('fov'))),
    depth: Number(data.get('depth')),
    error: Number(data.get('error'))
  };
}
