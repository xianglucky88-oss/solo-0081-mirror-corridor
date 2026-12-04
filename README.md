# 镜廊光线台

展陈设计者摆放有限矩形镜片和道具，在可移动透视相机上预览多次反射，按像素回看命中路径和镜片次序。

## 本地启动

需要 Node.js 20 或更高版本，使用 Linux 或其他支持 Node.js 的系统。项目无第三方 npm 依赖。

```sh
npm run build
npm start
```

浏览器打开 `http://127.0.0.1:8080`。用 `PORT=8090 npm start` 修改端口。默认监听回环地址。在容器内服务时可显式设置 `BIND_HOST=0.0.0.0`。

内置对向镜片、两只球体与格纹地板。导入场景接受 `sky`、`light` 和 `objects`。物件拥有唯一 `id` 和 `kind`。镜片和平板带 `center`、`normal`、`up`、`width`、`height`、`color`，镜片另带 `reflectance`，平板可带 `checker`。球体带 `center`、`radius`、`color`。颜色为线性 RGB。

镜片支持可选的背面镀层：加 `backCoating: true`（或 `back: {}` / `backTransmission` 等字段）后，同一矩形的正反两面都参与观察命中，点查路径会标注实际命中的 `front`/`back` 面；背面镀层的 `color` 与 `reflectance` 与正面相同。两个面还可各自设置 `0–1` 的**直射透光比例**：正面用 `transmission`（或 `frontTransmission`），背面用 `backTransmission`（或 `back: { transmission }`）；未设置按 `0` 即不透光处理。灯段照明按“从灯过来”的入射面选取比例（与相机命中的面可以相反），不同距离镀层的比例连乘，同一距离的多个物件只让对象顺序最靠前的生效；球体、平板和无背镀层老镜仍遮断灯段，环境底亮固定 `0.2`。点查结果的 `direct.chain` 与页面路径面板列出每个灯段物件的入射面、动作和合计透光比例，与成图共用同一计算。

`npm run demo` 输出所有内置场景走过生产模块的结果。自动化测试延后。

## 背面镀层核对

`npm run verify` 运行背面镀层需求的完整核对矩阵（46 项断言），把画面与报告写入 `verify-output/`：

- `01-back-view-depth4.png` / `02-back-view-depth0.png`：从镜背看 M1，灯从正面以 `0.5` 透光穿过 M1 照亮同一张展牌；点查 RGB 与成图逐通道一致，depth=0 镜背余色为 `[108,110,111]`。
- `03-stacked-depth4.png`：灯段叠放不同距离的 M2（比例 `0.6`）与同距、排序更后的 M3；只有不同距离的 M1×M2 共同减光，合计透光 `0.30`，M3 因同距优先被忽略。
- `04-moved-depth0.png` / `05-moved-depth4.png`：M2 挪到灯后离开灯段，展牌亮度恢复为仅 M1 的 `0.5`（depth0 与 depth4 相同），镜背余色仍按背面命中显示。
- `06-opaque-front-compare.png`：正面比例缺省为 0 的对照，展牌只剩环境底亮 `0.2`。
- `backcoat-scene.json` 可直接用页面“导入场景”加载；`report.json` 含全部断言与数值。`npm run demo -- backcoat` 输出同一矩阵的 JSON 摘要。
