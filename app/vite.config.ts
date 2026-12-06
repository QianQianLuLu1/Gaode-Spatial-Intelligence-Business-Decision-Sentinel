import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'

/* GE_OFFLINE=1 只给单文件离线包用：单入口 + 相对 base + 单一 JS 块，
   避免 file:// 下相对模块导入被 CORS 拒绝。默认构建完全不受影响。
   GE_STATIC=1 给静态托管用（GitHub Pages / Vercel 等）：相对 base，
   产物可挂在任意子路径；本地 serve.mjs 托管仍用默认 /workbench/。 */
const OFFLINE = process.env.GE_OFFLINE === '1'
const STATIC = process.env.GE_STATIC === '1'

export default defineConfig({
  base: OFFLINE || STATIC ? './' : '/workbench/',
  plugins: [
    vue(),
    Components({
      resolvers: [ElementPlusResolver({ importStyle: 'css' })],
      dts: 'src/components.d.ts',
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    outDir: OFFLINE ? '../offline-build' : '../workbench',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      /* 两个入口：工作台 index.html；演示模式 demo.html（/demo 服务它，独立 HTML 不混路由）。
         离线包只取 demo，并把所有动态导入并进一个 JS 块。 */
      input: OFFLINE
        ? { demo: fileURLToPath(new URL('./demo.html', import.meta.url)) }
        : {
            main: fileURLToPath(new URL('./index.html', import.meta.url)),
            demo: fileURLToPath(new URL('./demo.html', import.meta.url)),
          },
      ...(OFFLINE
        ? {
            output: {
              inlineDynamicImports: true,
              entryFileNames: 'assets/demo.js',
              assetFileNames: 'assets/demo.[ext]',
            },
          }
        : {}),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8787',
      '/_AMapService': 'http://127.0.0.1:8787',
      '/_AMapStyles': 'http://127.0.0.1:8787',
    },
  },
  test: {
    environment: 'jsdom',
    css: true,
    server: { deps: { inline: ['element-plus'] } },
    globals: true,
    include: ['src/**/*.spec.ts'],
    /* jsdom 无 canvas：给 ECharts/zrender 提供 2D 上下文 stub，见 vitest.setup.ts。 */
    setupFiles: ['vitest.setup.ts'],
    restoreMocks: true,
    pool: 'threads',
    maxWorkers: 2,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
})
