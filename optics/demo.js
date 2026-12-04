const panel = (id, kind, center, normal, up, width, height, color, optics = {}) => ({ id, kind, center, normal, up, width, height, color, ...optics });
export const studio = {
  sky: [0.055, 0.09, 0.14], light: [-1, 4, 2.8], objects: [
    panel('左镜', 'mirror', [-1.65, 0.05, -0.35], [1, 0, 0], [0, 1, 0], 4.3, 2.65, [0.91, 0.98, 1], { reflectance: 0.87 }),
    panel('右镜', 'mirror', [1.65, 0.05, -0.6], [-1, 0, 0], [0, 1, 0], 3.6, 2.65, [0.97, 0.91, 1], { reflectance: 0.86, roughness: 0.6 }),
    panel('幕墙', 'panel', [0, 0, -3.2], [0, 0, 1], [0, 1, 0], 8, 6, [0.17, 0.42, 0.54]),
    panel('地板', 'panel', [0, -1.3, 0], [0, 1, 0], [0, 0, -1], 10, 12, [0.44, 0.36, 0.29], { checker: 0.8 }),
    { id: '橙球', kind: 'sphere', center: [-0.55, -0.62, -0.6], radius: 0.67, color: [0.94, 0.24, 0.07] },
    { id: '青球', kind: 'sphere', center: [0.65, -0.86, -1.45], radius: 0.43, color: [0.04, 0.88, 0.7] }
  ]
};
