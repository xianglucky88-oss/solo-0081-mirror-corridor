// 半影核对台：矩形面灯照向幕墙，两片错开挡板的影子部分重合，
// 一块挡板位于灯背后不得挡光，侧面反光镜用于核对镜中半影
export const rig = {
  sky: [0.03, 0.04, 0.06],
  light: { shape: 'rect', center: [0, 0.5, 0.5], normal: [0, 0, -1], up: [0, 1, 0], width: 2, height: 1.2, color: [6, 6, 6] },
  objects: [
    { id: '幕墙', kind: 'panel', center: [0, 0, -3], normal: [0, 0, 1], up: [0, 1, 0], width: 8, height: 6, color: [0.7, 0.7, 0.7] },
    { id: '挡片甲', kind: 'panel', center: [-0.45, 0.55, -1], normal: [0, 0, 1], up: [0, 1, 0], width: 1, height: 2.2, color: [0.5, 0.5, 0.5] },
    { id: '挡片乙', kind: 'panel', center: [0.45, 0.45, -1.6], normal: [0, 0, -1], up: [0, 1, 0], width: 1, height: 2.2, color: [0.5, 0.5, 0.5] },
    { id: '灯后挡板', kind: 'panel', center: [-1.2, 0.5, 1.6], normal: [0, 0, 1], up: [0, 1, 0], width: 2, height: 3, color: [0.4, 0.4, 0.4] },
    { id: '反光镜', kind: 'mirror', center: [3.2, 0.5, -1.35], normal: [-1, 0, 0], up: [0, 1, 0], width: 3.1, height: 2, color: [1, 1, 1], reflectance: 0.9 }
  ]
};
