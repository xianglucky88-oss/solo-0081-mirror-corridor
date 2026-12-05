export const multiply = (a, b) => a.map((x, i) => x * b[i]);
export const add = (a, b) => a.map((x, i) => x + b[i]);
export function toDisplay(value) {
  const linear = Math.max(0, Math.min(1, value));
  const srgb = linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055;
  return Math.round(srgb * 255);
}
