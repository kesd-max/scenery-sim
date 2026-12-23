# 风景模拟器 · Scenery Sim

基于 Three.js + Rapier 的 WebGL 第一人称风景漫游：
村庄、海边黄昏小径、实时时间 / 天气 / 季节、程序化植被、足球场和像素风 UI。

## 本地运行

需要 Node.js 20+（推荐 22）和现代浏览器（支持 WebAssembly、WebGL2）。

```bash
npm install
npm run dev        # 本地开发：http://localhost:5173/
npm run build      # 生产构建到 dist/
npm run preview    # 本地预览生产包：http://localhost:4173/
```

## 部署到 GitHub Pages

项目已经配置好相对资源路径（`vite.config.ts` 的 `base: './'`）和 GitHub Actions 工作流，
部署在 `https://<你的用户名>.github.io/<仓库名>/` 这样的子路径下也能正常加载。

1. 把本项目上传到一个 GitHub 仓库（默认分支用 `main` 或 `master` 都可以）。
2. 打开仓库 **Settings → Pages**；
3. **Build and deployment → Source** 选 **GitHub Actions**；
4. 推送代码后会运行 `.github/workflows/deploy.yml`，完成后在 **Actions** 里拿到页面地址。

也可以不走工作流：把 `npm run build` 生成的 `dist/` 目录内容直接上传到一个仓库，
在 Pages 里选择从该分支根目录发布即可（`dist` 内已经带 `.nojekyll`）。

## 加载优化

- 首屏只加载 React 菜单壳，3D 引擎 / 物理 wasm 通过动态 import 在后台加载；
  菜单会先显示静态风景背景并禁用按钮，引擎就绪后再切到实时 3D 场景；
- Rapier 使用独立 `.wasm`（浏览器）而不是 4MB 内嵌 base64 的 JS 包；
- PBR 贴图改为 WebP，AO / roughness 降到 512，体积约 1.8MB → 0.7MB；
- UI 字体从 78 个 unicode-range 子集裁成单个约 71KB 的 WOFF2；
- 除去了不再使用的旧 GLB，构建资源路径改为相对路径（GitHub Pages 子路径可直接用）。

## 目录说明

| 路径 | 说明 |
|---|---|
| `src/game` | 3D 场景、玩法、物理、植被、天气等核心代码 |
| `src/ui` | React 界面（像素风菜单 / HUD / 设置 / 音乐播放器） |
| `public/assets` | 运行时贴图、音乐（已压缩为 WebP / 字体许可证） |
| `src/assets` | 字体单文件子集与菜单静态背景图（由 Vite 处理） |
| `tools` | 截图 / 性能 / 布局探针脚本（不进构建产物） |
| `scripts` | 素材预处理脚本 |
| `dist` | `npm run build` 生成的生产包，可直接静态托管 |

## 素材与许可证

- 主人公、海边灯塔 / 花草 / 月亮等均为项目内程序化生成，不依赖外部模型；
- UI 字体为 **Fusion Pixel 12px**（SIL OFL 1.1），许可证在
  `public/fonts/fusion-pixel/OFL.txt`；
- 贴图 / 音乐来源与许可证登记见 [`ASSET_CREDITS.md`](./ASSET_CREDITS.md)。

## 操作

WASD 移动 · Shift 冲刺 · Space 跳跃 · C 蹲下 · E 交互/坐椅 · P 照相 · V 视角 · G 躺地 · Esc 暂停。
