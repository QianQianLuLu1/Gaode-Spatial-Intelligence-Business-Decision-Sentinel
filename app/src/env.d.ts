/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
  export default component
}

declare module '@amap/amap-jsapi-loader' {
  const AMapLoader: {
    load(options: Record<string, unknown>): Promise<typeof AMap>
  }
  export default AMapLoader
}

declare const AMap: any
