# 风景模拟器 · Scenery Sim

![Online Demo](https://img.shields.io/badge/Online%20Demo-Play%20Now-d7e34a?style=for-the-badge)

![GitHub](https://img.shields.io/badge/GitHub-View%20Source-181717?style=for-the-badge\&logo=github\&logoColor=white)

![Three.js](https://img.shields.io/badge/Three.js-0.171-000000?style=flat-square)

![Rapier](https://img.shields.io/badge/Rapier-0.21-00A8E8?style=flat-square)

![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square)

![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square)

![Fusion Pixel](https://img.shields.io/badge/Font-Fusion%20Pixel-2b2b2b?style=flat-square)



**用AI制作的小垃圾**

基于 **Three.js + Rapier + React + Vite** 的 WebGL 第一人称风景漫游：  
自由模式的主村庄、海边黄昏小径与灯塔、实时时间 / 天气 / 季节、程序化植被、  
足球场、像素风 UI，以及桌面浏览器直接访问。

![风景模拟器主视觉](src/assets/menu-bg.webp)

**快速导航：** [本地运行](#本地运行) · [操作](#操作) · [技术栈](#技术栈) · [素材与许可证](#素材与许可证)

## 本地运行

需要 [Node.js](https://nodejs.org/) 20+（推荐 22）和现代浏览器（支持 WebAssembly、WebGL2）。

```bash
npm install
npm run dev        # 开发：http://localhost:5173/
npm run build      # 类型检查 + GLSL 检查 + 生产构建到 dist/
npm run preview    # 本地预览生产包：http://localhost:4173/
```

## 操作

| 按键                 | 功能                     |
| ------------------ | ---------------------- |
| `WASD` / 方向键       | 移动                     |
| `Shift`            | 冲刺                     |
| `Space`            | 跳跃；攀爬时吸附 / 松手          |
| `C` / `Ctrl` / `Z` | 蹲下（按住）                 |
| `E`                | 开门、开关门、坐椅子 / 起身、攀爬     |
| `P`                | 照相模式（隐藏 HUD、冻结人物、滚轮变焦） |
| `V`                | 第一 / 第三人称切换            |
| `G`                | 躺地放松（移动会打断）            |
| `Esc`              | 暂停 / 释放鼠标              |

## 特色

- **主村庄自由漫游**：村舍、教堂、办公主楼、水井、足球场、街灯与长椅。
- **时空门与海边**：主村庄的时空门可前往海边黄昏小径；有花海、薰衣草、灯塔与月亮。
- **实时环境系统**：时间（正午 / 下午 / 黄昏 / 夜晚 / 黎明）× 天气（晴 / 阴雨 / 暴雨 / 雾 / 雨后神光 / 细雨）× 季节，各自正交过渡。
- **程序化植被与角色**：草、灌木、花、竹林、藤蔓、树和 MC 风格方块人都不依赖外部 3D 模型。
- **光影**：4096 阴影贴图、PCF 软阴影、强化的日光/阴影对比、泛光、体积光、分离色调与胶片颗粒。
- **像素风界面**：Fusion Pixel 12px 字体、菜单、HUD、设置、音乐播放器和歌词浮层。
- **加载优化**：菜单壳先显示，3D 引擎与物理 wasm 后台加载；贴图和字体已压缩（详见[加载优化](#加载优化)）。
- **GitHub Pages 就绪**：已配置相对资源路径和自动部署工作流。

## 加载优化

- 首屏只加载 React 菜单壳，3D 引擎 / 物理 wasm 通过动态 import 在后台加载；  
  菜单先显示静态风景背景并禁用按钮，引擎就绪后再切到实时 3D 场景；
- Rapier 使用独立 `.wasm`（浏览器）而不是 4MB 内嵌 base64 的 JS 包；
- PBR 贴图改为 WebP，AO / roughness 降到 512，体积约 1.8MB → 0.7MB；
- UI 字体从 78 个 unicode-range 子集裁成单个约 71KB 的 WOFF2；
- 除去了不再使用的旧 GLB，构建资源路径改为相对路径（GitHub Pages 子路径可直接用）；
- 首屏贴图在 HTML 中用 `preload` 与引擎构建并行下载。

## 技术栈

| 技术              | 用途                             | 链接                                                                        |
| --------------- | ------------------------------ | ------------------------------------------------------------------------- |
| Three.js        | WebGL 场景、材质、阴影、后处理             | [threejs.org](https://threejs.org/)                                       |
| Rapier          | 3D 物理（Rust/WASM）               | [rapier.rs](https://rapier.rs/)                                           |
| React           | 菜单 / HUD / 设置 / 音乐播放器          | [react.dev](https://react.dev/)                                           |
| Vite            | 开发服务器与生产构建                     | [vite.dev](https://vite.dev/)                                             |
| Vite wasm 插件    | 让 Rapier 的独立 wasm 正常参与 Vite 构建 | [vite-plugin-wasm](https://github.com/Menci/vite-plugin-wasm)             |
| Fusion Pixel    | 像素字体（SIL OFL 1.1）              | [TakWolf/fusion-pixel-font](https://github.com/TakWolf/fusion-pixel-font) |
| Playwright Core | 截图与浏览器回归测试脚本                   | [playwright.dev](https://playwright.dev/)                                 |

## 目录说明

| 路径                                         | 说明                                 |
| ------------------------------------------ | ---------------------------------- |
| [`source/src/game`](./source/src/game)                   | 3D 场景、玩法、物理、植被、天气等核心代码             |
| [`source/src/ui`](./source/src/ui)                       | React 界面（像素风菜单 / HUD / 设置 / 音乐播放器） |
| [`source/src/assets`](./source/src/assets)               | 字体单文件子集与菜单静态背景图（由 Vite 处理）         |
| [`source/public/assets`](./source/public/assets)         | 运行时贴图、音乐（贴图已压缩为 WebP）              |
| [`source/public/fonts`](./source/public/fonts)           | 字体许可证（OFL.txt）                     |
| [`source/source/tools`](./source/tools)                         | 截图 / 性能 / 布局探针脚本（不进构建产物）           |
| [`source/scripts`](./source/scripts)                     | 素材预处理脚本                            |
| [`.github/workflows`](./.github/workflows) | GitHub Pages 自动部署工作流               |


## 素材与许可证

- 主人公、海边灯塔 / 花草 / 月亮等均为项目内程序化生成，不依赖外部模型；
- 像素字体 **Fusion Pixel 12px** 使用 SIL OFL 1.1；  
  许可证在 [`public/fonts/fusion-pixel/OFL.txt`](./public/fonts/fusion-pixel/OFL.txt)，  
  字体项目：[TakWolf/fusion-pixel-font](https://github.com/TakWolf/fusion-pixel-font)；
- 贴图 / 音乐来源与许可证登记见 [`ASSET_CREDITS.md`](./ASSET_CREDITS.md)。
- 如果你要把项目开源，建议再补一个自己的代码 `LICENSE` 文件。

