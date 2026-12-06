import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'

export default defineConfig({
  base: '/workbench/',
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
    outDir: '../workbench',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      /* 两个入口：工作台 index.html；演示模式 demo.html（/demo 服务它，独立 HTML 不混路由） */
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        demo: fileURLToPath(new URL('./demo.html', import.meta.url)),
      },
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
    restoreMocks: true,
    pool: 'threads',
    maxWorkers: 2,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
})
