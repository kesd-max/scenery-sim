import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import wasm from 'vite-plugin-wasm';

/**
 * 第三方大库拆成独立 chunk（Vite 生产构建）。
 *
 * ## 为什么要拆（原状：单个 index.js ≈ 5.4MB / gzip ≈ 1.96MB）
 *
 * 单 chunk 的问题不是"总下载量变大"，而是：
 * - 任何一行业务代码改动（改个文案、调个参数）都会让整个 5.4MB 的
 *   文件 hash 变化，用户缓存全部失效 —— 第三方库其实一字节没变；
 * - 一个 5.4MB 的脚本只能在主线程整段解析完之后才开始执行，
 *   而拆开后三个库 chunk 可以并行下载、各自独立缓存。
 *
 * 分组：three（渲染引擎，~700KB）/ physics（Rapier + 内联 wasm，最大头）
 * / react（UI 框架）/ vendor（其余零散依赖）。
 * 注意 `@dimforge` 必须排在 `three` 前面判断，React 要在通用 vendor 前判断。
 */
export default defineConfig({
  /**
   * 相对路径：GitHub Pages 的项目页会部署在 /<repo>/ 子路径下，
   * 绝对 /assets/... 会全部 404。用 ./ 后 dist 可放任意目录/子路径。
   */
  base: './',
  plugins: [react(), wasm()],
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('@dimforge') || id.includes('rapier')) return 'physics';
          if (id.includes('three')) return 'three';
          if (id.includes('react') || id.includes('scheduler')) return 'react';
          return 'vendor';
        },
      },
    },
  },
});
