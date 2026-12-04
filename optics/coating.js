import { dot, scale } from './vector.js';

// 镜面镀层：正面始终是原矩形镜的镀层（color/reflectance 沿用对象字段）；
// 可选的背面镀层与正面同色同反射率，只额外决定背面是否参与命中，
// 以及两个面各自对“灯段直射光”的透光比例（0–1，缺省 0 = 不透光）。

export function parseRatio(value, name = '直射透光比例') {
  if (value === undefined || value === null) return 0;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw Error(`${name} 需要是 0–1 之间的数值`);
  }
  return value;
}

function nestedRatio(container, ...keys) {
  if (!container || typeof container !== 'object') return undefined;
  for (const key of keys) {
    if (container[key] !== undefined && container[key] !== null) return container[key];
  }
  return undefined;
}

function sideContainerValue(container) {
  if (container === undefined || container === null) return undefined;
  if (typeof container === 'number') return container;
  return nestedRatio(container, 'transmission', 'transmittance', 'ratio');
}

// 背面镀层是否配置：显式开关、back 对象、或任一背面透光字段都算配置了背面镀层。
// 已经过 rectangle 归一化的对象带有布尔 backCoating，以它为准（默认 0 的
// backTransmission 不应反过来把老镜判成背镀镜）。
export function backFaceEnabled(o) {
  if (typeof o.backCoating === 'boolean') return o.backCoating;
  if (o.backCoating === true || (o.backCoating && typeof o.backCoating === 'object')) return true;
  if (o.back !== undefined && o.back !== null) return true;
  if (o.backTransmission !== undefined && o.backTransmission !== null) return true;
  if (o.backTransmittance !== undefined && o.backTransmittance !== null) return true;
  if (o.backRatio !== undefined && o.backRatio !== null) return true;
  for (const group of [o.transmissions, o.coatings, o.sides, o.faces, o.lightTransmission]) {
    if (group && typeof group === 'object' && (group.back !== undefined || group.backTransmission !== undefined || group.backRatio !== undefined)) return true;
  }
  return false;
}

function frontRatioInput(o) {
  const explicit = o.frontTransmission ?? o.frontTransmittance ?? o.frontRatio ?? o.directTransmission ?? o.transmission;
  if (explicit !== undefined) return explicit;
  const viaFront = sideContainerValue(o.front);
  if (viaFront !== undefined) return viaFront;
  for (const group of [o.transmissions, o.coatings, o.sides, o.faces, o.lightTransmission]) {
    const v = nestedRatio(group, 'front', 'frontTransmission', 'frontRatio');
    if (v !== undefined) return v;
  }
  return undefined;
}

function backRatioInput(o) {
  const explicit = o.backTransmission ?? o.backTransmittance ?? o.backRatio;
  if (explicit !== undefined) return explicit;
  if (o.backCoating && typeof o.backCoating === 'object') {
    const v = nestedRatio(o.backCoating, 'transmission', 'transmittance', 'ratio');
    if (v !== undefined) return v;
  }
  const viaBack = sideContainerValue(o.back);
  if (viaBack !== undefined) return viaBack;
  for (const group of [o.transmissions, o.coatings, o.sides, o.faces, o.lightTransmission]) {
    const v = nestedRatio(group, 'back', 'backTransmission', 'backRatio');
    if (v !== undefined) return v;
  }
  return undefined;
}

// 归一化后的镀层参数（rectangle 构造时调用；直接传入未归一化对象时也可兜底）。
export function mirrorCoating(o) {
  return {
    frontTransmission: parseRatio(frontRatioInput(o), '正面直射透光比例'),
    backCoating: backFaceEnabled(o),
    backTransmission: parseRatio(backRatioInput(o), '背面直射透光比例')
  };
}

// 观察光线命中时认定的入射面：ray 方向与镜面声明法线（正面朝外）反向为正面。
export function observationFace(rayDirection, o) {
  return dot(rayDirection, o.forward) < 0 ? 'front' : 'back';
}

// 灯段阴影射线是“着色点 → 灯”，而光实际沿“灯 → 着色点”传播；
// 透光比例必须按从灯过来的入射面选取，因此侧别可能与相机命中的面相反。
export function lightIncidentFace(shadowDirection, o) {
  const lightTravel = scale(shadowDirection, -1);
  return dot(lightTravel, o.forward) < 0 ? 'front' : 'back';
}

export function sideTransmission(o, face) {
  if (face === 'back') {
    return o.backTransmission ?? mirrorCoating(o).backTransmission;
  }
  return o.frontTransmission ?? mirrorCoating(o).frontTransmission;
}

export const FACE_LABEL = { front: '正面', back: '背面' };
