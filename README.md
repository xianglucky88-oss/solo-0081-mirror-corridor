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

预览页可切换限额模式：填写每批允许的实际几何求交次数（最少 1 次），逐批推进；包围范围粗筛不计入限额，未完成像素可点选优先并查看已确定路径，出完整幅前不能导出。

`npm run demo` 输出所有内置场景走过生产模块的结果。自动化测试延后。
