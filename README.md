# 广州长隆旅游度假区 · 3D 第一人称旅游导览 (Chimelong 3D Tour Guide)

面向游客与亲子家庭的第一人称 3D 导览应用（Three.js + Blender + 即梦 AI），包含真实园区地理坐标、官网实拍照片与最新营业/停运信息、广州当地实时天气驱动的 3D 天气效果、真人级语音讲解与 2027 春节亲子互动玩法。

## 在线预览（GitHub Pages）

`https://yamasite.github.io/chime-long-tour/`

## 本地运行

```bash
npm install
npm run dev            # 开发服务器（默认 5173，--host 0.0.0.0 支持局域网访问）
npm run build          # 生产构建到 dist/
npm run preview        # 预览生产构建
```

macOS 也可双击 `启动长隆导览.command` 一键启动开发服务器并打开浏览器。

## 一键发布到 GitHub Pages

已配置好对 `yamasite/chime-long-tour` 的 SSH 访问权限的机器上执行：

```bash
npm run deploy
```

该命令会自动 `npm run build`，提交并推送 `main` 源码分支，并将 `dist/` 强制更新推送到 `gh-pages` 分支（Pages 设置为 `gh-pages` 根目录时约 1 分钟生效）。

## 渲染与画质技术要点

- 动态天空 IBL：把当前天空/云层着色器周期性烘焙成 PMREM 环境贴图，金属轨道、玻璃与水面实时反射真实天空色温。
- 3072/2048 高分辨率 PCF 软阴影 + 冷暖光分离（暖色日光主光 + 冷蓝天光补光）+ ACESFilmic 色调映射。
- 夜晚自动启用半分辨率 UnrealBloom 柔光镜头；白天直接渲染利用原生画布 MSAA 达到满帧。
- 静态建筑模型按空间网格合并为顶点色批次（Static Batching）+ 树木按 400m 网格实例化分块做视锥/阴影剔除 + UI 脏检查更新，保证高画质下高帧率。

## 特色功能

- 第一人称漫游（PointerLock/拖动环顾、碰撞与湖泊阻挡、自动沿路带路、F 键空中俯瞰、手机虚拟摇杆）
- 122 个 POI，64 个配官网实拍照片；小地图 + 分类过滤大地图 + 5 张官方手绘高清导览图
- A* 网格寻路绕开建筑与水系，带 3D 蓝色导航路线与目的地光柱
- 25 段即梦成人导游配音 + 12 段「小隆姐姐」童趣配音；其余景点支持浏览器 TTS 兜底
- 实时天气联动（Open-Meteo 主用、wttr.in 备用）：晴雨雷雾雪、闪电雷声、地面积水涟漪、风摇树摆、昼夜灯光，支持手动天气预设与时段模拟
- 2027 羊年春节亲子玩法：童趣故事讲解模式、新春红灯笼庙会、生肖小羊雕塑与 3D 烟花秀、12 枚探险徽章自动打卡与可打印电子奖状、2027 春节票务新政攻略与行前勾选清单

## 模型与数据说明

- 3D 模型全部由本机 Blender 程序化生成（零付费建模积分），位于 `blender_models/`：`build_models.py` 生成基础模型库，`upgrade_models.py` 生成高精度动物五官/车厢乘客与访客/生肖羊升级模型。重新生成顺序：先运行 `build_models.py`，再运行 `upgrade_models.py`。
- `public/data/` 为构建好的园区几何、POI 与攻略 JSON。`scripts/` 内部分原始调研脚本依赖本地未入库的调研中间文件（成品 JSON 已包含在 `public/data/` 中）。
- 信息整理自 OpenStreetMap（ODbL）与长隆官网 2026 年 12 月公开页面/时间表海报；出行与参玩请以官方当日现场公告为准。
