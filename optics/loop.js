import { multiply, add } from './color.js';

// 闭环判定的容差：理想闭合路径在反射起点偏移后的落点残差不超过 4e-5，
// 而逐圈滑移的落点差随扰动增长，远大于该容差。
export const POINT_TOLERANCE = 1e-4;
const DIRECTION_TOLERANCE = 1e-10;
const AXIS_TOLERANCE = 1e-12;

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// 仅对法线与场景轴平行的矩形镜启用闭环判定。
export function axisAligned(mirror) {
  const n = mirror.forward;
  return [0, 1, 2].some(axis => Math.abs(Math.abs(n[axis]) - 1) <= AXIS_TOLERANCE && n.every((v, i) => i === axis || Math.abs(v) <= AXIS_TOLERANCE));
}

function sameState(candidate, earlier) {
  return candidate.object === earlier.object
    && distance(candidate.point, earlier.point) <= POINT_TOLERANCE
    && distance(candidate.direction, earlier.direction) <= DIRECTION_TOLERANCE;
}

// 在已记录的镜片命中状态里寻找同面、同点、同入射方向的重复状态。
// 各次命中都由原求交规则的最近面产生，因此状态重复即代表沿途各面确为最近面。
export function findLoop(states) {
  const current = states[states.length - 1];
  if (!axisAligned(current.object)) return null;
  for (let i = states.length - 2; i >= 0; i--) {
    const earlier = states[i];
    if (!axisAligned(earlier.object)) continue;
    if (sameState(current, earlier)) return { start: i, length: states.length - 1 - i };
  }
  return null;
}

// 计算环内每圈的通量衰减 L、每圈自发光贡献 S，以及入环前的累积亮度。
// 一圈从 start 状态回到同一状态，包含环上每面镜（含末面）的反射，
// 因此 L 取闭合状态与入口状态的通量比；S 按各命中点到达通量加权自发光。
// 入环前的积光取入口状态之前的累积值，避免把入口命中在 S 与前缀里重复计算。
export function loopContribution(states, start, length) {
  const ring = states.slice(start, start + length);
  const entry = states[start].throughput;
  const repeat = states[start + length].throughput;
  const factor = entry.map((value, ch) => (value === 0 ? 0 : repeat[ch] / value));
  const perLoop = [0, 0, 0];
  for (const state of ring) {
    const emission = state.object.emission ?? [0, 0, 0];
    for (let ch = 0; ch < 3; ch++) perLoop[ch] += state.throughput[ch] * emission[ch];
  }
  const prefix = start === 0 ? [0, 0, 0] : states[start - 1].emitted.slice();
  return { factor, perLoop, prefix };
}

// 闭合后的环上积光。L<1 的通道按几何级数收敛；L=1 且有正贡献的通道无有限亮度。
export function closeLoop(states, start, length) {
  const { factor, perLoop, prefix } = loopContribution(states, start, length);
  const color = prefix.slice();
  const infinite = [false, false, false];
  for (let ch = 0; ch < 3; ch++) {
    if (!(perLoop[ch] > 0)) continue;
    if (factor[ch] >= 1) infinite[ch] = true;
    else color[ch] += perLoop[ch] / (1 - factor[ch]);
  }
  return {
    color,
    infinite,
    factor,
    perLoop,
    start,
    length,
    mirrors: states.slice(start, start + length).map(state => state.object.id)
  };
}

export const accumulateEmission = (emitted, throughput, mirror) =>
  add(emitted, multiply(throughput, mirror.emission ?? [0, 0, 0]));
