# 镜廊光线台

展陈设计者摆放有限矩形镜片和道具，在可移动透视相机上预览多次反射，按像素回看命中路径和镜片次序。

`optics/` 保存领域计算与规则。`viewer/` 连接页面、交互和导出。`tools/` 提供静态构建、启动和本地样例操作。导入素材由浏览器本地处理。

内置对向镜片、两只球体与格纹地板。导入场景接受 `sky`、`light` 和 `objects`。物件拥有唯一 `id` 和 `kind`。镜片和平板带 `center`、`normal`、`up`、`width`、`height`、`color`，镜片另带 `reflectance`，平板可带 `checker`。球体带 `center`、`radius`、`color`。颜色为线性 RGB。

## 有限孔径相机与镜路锁焦

在原针孔预览之上增加了可选的有限孔径相机（孔径边长为 0 时与原预览逐字节一致）：

1. **选对焦点**：点击“点选平板对焦点”后点击画布中镜内的展牌影像（自动记录所命中的平板点与observed镜路），或用“对焦平板”下拉框把某块平板中心设为对焦点。
2. **给有序镜路**：在“有序镜路”编辑器里按光线从眼点出发的顺序加入/排序/移除镜片；空镜路表示直看。
3. **锁焦判定**（`optics/focus.js` 的 `lockFocus`，纯函数，换机位或换场景后重新调用即重判）：只有孔径中心（原眼点）的视线能在原反射预算内，按给定次序从这些**有限镜片的正面**依次命中并确实到达平板上的所选点，且该点经镜路反折叠得到的虚像位于相机光轴前方，才返回 `locked: true`；否则给出中文原因（`virtual-behind-camera`、`chain-mismatch`、`central-missed-scene` 等）。
4. **焦平面与孔径光线**：锁焦后保持原视场角；焦平面穿过虚像且垂直于相机光轴。孔径是以眼点为中心、边平行于相机 `right/up` 轴的均匀方形（`optics/aperture.js`）。每个像素的每条孔径光线从孔径采样点出发，汇向该像素原针孔射线与焦平面的交点，再交给原 `trace` 完成实际遮挡、镜缘、反射限次与光照。
5. **成图**：每像素先平均全部孔径样本的**线性颜色**，再做原 sRGB 显示变换（`renderAperture`；浏览器内由 `viewer/aperture-render.js` 分块渐进渲染）。
6. **点查**（`apertureQuery`）：对指定像素返回本次成图口径的线性 RGB、三类孔径面积份额——`focus`（严格按指定镜路到达对焦平板）、`background`（落到背景）、`other`（挡板/其他表面/别的镜路/上限等）——以及 96×96 确定性分层网格的逐格分类（界面上的孔径覆盖图）。`tracePoint(s,t)` / `traceAperturePoint` 可沿孔径上 `s,t∈[0,1]` 的指定点复算实际光路。确定性分层采样无随机失败；对高密度真值的六项误差在验收中 ≤ 0.003（要求 ≤ 0.05）。

页面右上角“载入锁焦样景”会加载 `optics/focus-scene.js` 编排的验收场景：两面不共面镜锁住同一展牌，镜前窄挡板截住一条孔径带，第二面镜的平移镜缘再漏过一条背景带，三部分进入同一中心像素；可在该场景基础上改参数复现“挪动挡板/镜缘 → 覆盖与点查变化”和“把镜挪到中央光线走不过 → 报失焦”。

## 本地启动

需要 Node.js 20 或更高版本，使用 Linux 或其他支持 Node.js 的系统。项目无第三方 npm 依赖（浏览器端也不打包依赖）。

```sh
npm run build
npm start
```

浏览器打开 `http://127.0.0.1:8080`。用 `PORT=8090 npm start` 修改端口。默认监听回环地址。在容器内服务时可显式设置 `BIND_HOST=0.0.0.0`。

`npm run demo` 输出所有内置场景走过生产模块的结果；`npm run demo -- aperture` 输出锁焦样景的锁焦、六项份额、指定孔径点光路与失焦对照。`npm run verify` 运行 `tools/verify-aperture.js` 的 36 项数值与行为验收（含六项对高密度真值 ≤ 0.05、零孔径等价、位置响应、失焦与直看回归）。

## 模块速览

- `optics/focus.js`：虚像反折叠、`lockFocus` 锁焦判定、焦平面求交。
- `optics/aperture.js`：孔径点/孔径光线、分层网格、结局分类、`apertureQuery`、`renderAperture`、`traceAperturePoint`。
- `optics/focus-scene.js`：两面不共面镜 + 展牌 + 窄挡板的可调锁焦样景工厂。
- `viewer/aperture-panel.js`：点查六项、份额条、孔径覆盖图与指定点追查面板。
- `viewer/aperture-render.js`：浏览器分块渐进孔径成图。

既有工作流（环视、透视、最近面、镜缘、反射、递归、明暗、栅格、像素追查、预算对比）由 `tools/scenarios.js` 与 `npm run demo -- <id>` 覆盖。
