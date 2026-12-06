/**
 * vitest 全局 setup：jsdom 没有原生 canvas 实现，getContext 返回 null，
 * ECharts/zrender 初始化会崩溃（"Cannot read properties of null (reading 'clearRect')"）。
 * 这里给 2D 上下文提供最小 no-op stub：只让组件测试能挂载与卸载，
 * 不验证任何绘制结果——图表断言一律走 option 数据，不走像素。
 */

type CtxStub = Record<string, unknown> & {
  measureText: (text: string) => { width: number }
  createLinearGradient: () => { addColorStop: () => void }
  createRadialGradient: () => { addColorStop: () => void }
  createPattern: () => null
  getImageData: () => { data: Uint8ClampedArray; width: number; height: number }
  isPointInPath: () => boolean
}

function makeCtxStub(): CtxStub {
  const noop = (): void => undefined
  const base: CtxStub = {
    measureText: () => ({ width: 0 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    createPattern: () => null,
    getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
    isPointInPath: () => false,
  }
  return new Proxy(base, {
    get(target, prop, receiver) {
      if (prop in target) return Reflect.get(target, prop, receiver)
      /* 其余方法（clearRect/fillRect/beginPath/…）一律 no-op；属性赋值由 set 吞掉。 */
      if (prop === 'canvas') return receiver
      return noop
    },
    set() {
      return true
    },
  }) as CtxStub
}

if (typeof HTMLCanvasElement !== 'undefined') {
  const original = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function patched(
    this: HTMLCanvasElement,
    type: string,
    ...rest: unknown[]
  ): unknown {
    if (type === '2d') return makeCtxStub()
    /* webgl/webgl2 等保持原行为（jsdom 返回 null，调用方自行降级）。 */
    return original.call(this, type as never, ...rest)
  }
}

/* jsdom 同样没有 ResizeObserver：vue-echarts autoresize 与地图容器观察都依赖它，提供 no-op stub。 */
if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  ;(globalThis as unknown as { ResizeObserver: typeof ResizeObserverStub }).ResizeObserver =
    ResizeObserverStub
}
