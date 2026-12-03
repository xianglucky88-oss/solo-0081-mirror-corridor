export function number(value, min, max, name) {
  if (!Number.isFinite(value) || value < min || value > max) throw Error(`${name} 超出范围 ${min}–${max}`);
  return value;
}
export function triplet(value, min, max, name) {
  if (!Array.isArray(value) || value.length !== 3) throw Error(`${name} 需要三个数值`);
  return value.map(item => number(item, min, max, name));
}
