import { nearest } from './nearest.js';
import { carry, terminateMirror } from './throughput.js';
import { shade } from './shade.js';
import { multiply } from './color.js';
import { scale } from './vector.js';
import { evidence } from './evidence.js';
import { roughSamples } from './rough.js';

// 单像素展开的光路分支上限，防止病态场景指数爆炸；超出时显式报错而非静默丢光。
export const MAX_ROUTES_PER_PIXEL = 60000;

const TERMINAL_LABEL = { sky: '背景', surface: '漫反射表面', limit: '到达反射次数上限', invalid: '镜背/镜面无效方向' };

function luminance(c) {
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

// 加权多光路求值：粗糙镜把到达份额按确定性角域份额拆成多条实际光路，
// 每条路独立继续查找表面并累计原镀层衰减；像素线性颜色为全部路径贡献之和。
// 返回 routes（完整路径账本）、color（合并后的线性 RGB）与 selected（点查选中的一条路）。
export function evaluate(scene, ray, limit, options = {}) {
  const startBounce = options.startBounce ?? 0;
  const routes = [];
  const color = [0, 0, 0];
  let routeSeq = 0;
  let maxBounce = startBounce;

  function addRoute(route, contribution) {
    route.id = routeSeq++;
    routes.push(route);
    for (let i = 0; i < 3; i++) color[i] += contribution[i];
    if (routes.length > MAX_ROUTES_PER_PIXEL) {
      throw Error('单像素粗糙光路分支超过上限，请降低粗糙度或反射次数');
    }
  }

  function descend(currentRay, bounce, light, chain, angularWeight) {
    const hit = nearest(currentRay, scene);
    if (!hit) {
      const contribution = multiply(light, scene.sky);
      maxBounce = Math.max(maxBounce, bounce);
      addRoute({
        end: 'sky', endLabel: TERMINAL_LABEL.sky, bounce,
        terminal: 'sky', chain, throughput: light, angularWeight,
        contribution: contribution.slice()
      }, contribution);
      return;
    }

    const hitInfo = evidence(hit);
    const step = {
      ...hitInfo,
      bounce,
      ray: { origin: currentRay.origin.slice(), direction: currentRay.direction.slice() }
    };
    const nextChain = chain.concat(step);

    if (hit.object.kind !== 'mirror') {
      const contribution = multiply(light, shade(hit, scene));
      maxBounce = Math.max(maxBounce, bounce);
      addRoute({
        end: 'surface', endLabel: TERMINAL_LABEL.surface, bounce,
        terminal: hit.object.id, chain: nextChain, throughput: light, angularWeight,
        contribution: contribution.slice()
      }, contribution);
      return;
    }

    // 反射预算耗尽：按原规则显示镜色（本镜镀层不再乘入）。
    if (bounce === limit) {
      const contribution = multiply(light, terminateMirror(hit.object));
      maxBounce = Math.max(maxBounce, bounce);
      addRoute({
        end: 'limit', endLabel: TERMINAL_LABEL.limit, bounce,
        terminal: hit.object.id, chain: nextChain, throughput: light, angularWeight,
        contribution: contribution.slice()
      }, contribution);
      return;
    }

    // 先按原场景逐镜乘原镀层衰减（颜色偏色 × reflectance）。
    const coated = carry(light, hit.object);
    const samples = roughSamples(currentRay, hit);

    for (const sample of samples) {
      const scatter = {
        roughness: hit.object.roughness ?? 0,
        thetaMaxDeg: (hit.object.roughness ?? 0) * 10,
        deltaDeg: sample.deltaDeg,
        phiDeg: (sample.phi * 180) / Math.PI,
        sector: sample.sector,
        label: sample.label,
        share: sample.share,
        valid: sample.valid,
        frontDot: sample.frontDot
      };
      const mirrorStep = { ...nextChain[nextChain.length - 1], scatter };
      const branchChain = nextChain.slice(0, -1).concat(mirrorStep);
      const branchWeight = angularWeight * sample.share;

      if (!sample.valid || sample.share <= 0) {
        // 偏进镜背或沿镜面走的份额贡献为零；不把其余方向份额上调补回。
        const zero = [0, 0, 0];
        maxBounce = Math.max(maxBounce, bounce);
        addRoute({
          end: 'invalid', endLabel: TERMINAL_LABEL.invalid, bounce,
          terminal: hit.object.id, chain: branchChain,
          throughput: scale(coated, sample.share),
          angularWeight: branchWeight, contribution: zero
        }, zero);
        continue;
      }

      // 该角域的线性份额直接乘入本路光量，后续镀层与份额逐跳继续累计。
      const childLight = scale(coated, sample.share);
      const childRay = { origin: sample.origin, direction: sample.direction };
      descend(childRay, bounce + 1, childLight, branchChain, branchWeight);
    }
  }

  descend(ray, startBounce, [1, 1, 1], [], 1);

  // 点查默认选中计入贡献最大的一条实际光路（确定性，平局取先展开者）。
  let selected = routes[0];
  for (const route of routes) {
    if (route.end === 'invalid') continue;
    if (selected.end === 'invalid' || luminance(route.contribution) > luminance(selected.contribution)) selected = route;
  }

  const angularValid = routes.reduce((s, r) => s + (r.end === 'invalid' ? 0 : r.angularWeight), 0);
  const angularDropped = routes.reduce((s, r) => s + (r.end === 'invalid' ? r.angularWeight : 0), 0);

  return {
    color,
    routes,
    selectedId: selected.id,
    selected,
    path: selected.chain,
    end: selected.end,
    endLabel: selected.endLabel,
    bounce: selected.bounce,
    routeCount: routes.length,
    angularValid,
    angularDropped
  };
}
