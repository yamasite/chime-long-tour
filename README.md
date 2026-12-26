# 广州长隆旅游度假区 · 3D 第一人称旅游导览 (Chimelong 3D Tour Guide)

基于 Three.js + Blender（GLB 模型）+ 即梦 AI（配音/海报/BGM）+ OpenStreetMap 真实地理坐标 + 长隆官网最新游玩资讯构建的第一人称 3D 旅游导览网页应用，支持广州当地实时天气预报驱动的天气效果。

## 在线预览（GitHub Pages）

`https://yamasite.github.io/chime-long-tour/`

## 本地运行

```bash
npm install
npm run dev            # 开发服务器（默认 5173，--host 0.0.0.0 已配置可直接局域网访问）
npm run build          # 生产构建到 dist/
npm run preview        # 预览生产构建
```

macOS 也可双击 `启动长隆导览.command` 一键启动开发服务器并打开浏览器。

## 技术说明

- 数据：`public/data/` 内含地图几何、122 个 POI、精选路线与攻略 JSON（来源于 OpenStreetMap 真实坐标与长隆官网 2026-12-26 公开信息）。
- 3D 模型：`blender_models/build_models.py` 可用 Blender 5.x 重新生成全部 GLB 模型到 `public/assets/models/`（无需任何付费建模 API）。
- `scripts/` 中的数据构建脚本依赖本地调研中间产物（未纳入 git，已在 `public/data/` 提供生成好的成品 JSON）。
