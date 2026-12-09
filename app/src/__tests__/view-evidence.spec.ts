import { describe, expect, it } from 'vitest'
import { CAMERA_PRESETS, PITCH_LIMIT, PITCH_PRESETS, accessBearing, bearing, cameraFor, normalizePitch, normalizeRotation, readView } from '@/map/view-evidence'
import { createBaseLayerController, createTrafficLayer, setBuildingsVisible } from '@/map/layers'

describe('视角证据', () => {
  it('三档研判位固定为 0/45/75，且都不超官方 83° 上限', () => {
    expect([...PITCH_PRESETS]).toEqual([0, 45, 75])
    expect(Math.max(...PITCH_PRESETS)).toBeLessThanOrEqual(PITCH_LIMIT)
  })

  it('读取镜头：字段齐全才成立，非法中心返回 null 而不是补默认值', () => {
    const map = {
      getCenter: () => ({ lng: 112.987363, lat: 28.194129 }),
      getZoom: () => 15,
      getPitch: () => 45,
      getRotation: () => -30,
    }
    const view = readView(map, '2026-12-08T00:00:00.000Z')
    expect(view).toEqual({
      center: [112.987363, 28.194129],
      zoom: 15,
      pitch: 45,
      rotation: 330,
      at: '2026-12-08T00:00:00.000Z',
    })
    expect(readView({ getCenter: () => ({ lng: 'x', lat: 1 }), getZoom: () => 3 })).toBeNull()
    expect(readView(null)).toBeNull()
  })

  it('俯仰角钳制到 [0,83]，旋转归一到 [0,360)', () => {
    expect(normalizePitch(90)).toBe(83)
    expect(normalizePitch(-5)).toBe(0)
    expect(normalizePitch('abc')).toBe(45)
    expect(normalizeRotation(360)).toBe(0)
    expect(normalizeRotation(-1)).toBe(359)
    expect(normalizeRotation(725)).toBe(5)
  })
})

describe('四相机预设', () => {
  it('预设齐全且俯仰角都在 0–83° 内', () => {
    expect(CAMERA_PRESETS.map((item) => item.id)).toEqual(['overview', 'street', 'entrance', 'rivals'])
    for (const preset of CAMERA_PRESETS) {
      expect(preset.pitch).toBeGreaterThanOrEqual(0)
      expect(preset.pitch).toBeLessThanOrEqual(PITCH_LIMIT)
    }
  })

  it('方位角按真北顺时针计算，同点/非法坐标回落 0', () => {
    expect(bearing([112.9, 28.1], [112.9, 28.2])).toBe(0)
    expect(bearing([112.9, 28.1], [113.0, 28.1])).toBe(90)
    expect(bearing([112.9, 28.1], [112.9, 28.0])).toBe(180)
    expect(bearing([112.9, 28.1], [112.9, 28.1])).toBe(0)
    expect(bearing([Number.NaN, 28.1], [112.9, 28.2])).toBe(0)
  })

  it('主轴取步行 LineString 首尾；无几何返回 null', () => {
    const candidate = {
      steps: [
        { id: 'competition', evidence: [] },
        {
          id: 'access',
          evidence: [
            { geometry: { type: 'LineString', coordinates: [[112.9, 28.1], [112.9, 28.2]] } },
          ],
        },
      ],
    }
    expect(accessBearing(candidate)).toBe(0)
    expect(accessBearing({ steps: [] })).toBeNull()
    expect(accessBearing(null)).toBeNull()
    expect(
      accessBearing({ steps: [{ id: 'access', evidence: [{ geometry: { type: 'Point', coordinates: [1, 2] } }] }] }),
    ).toBeNull()
  })

  it('镜头参数：固定位忽略主轴，主轴缺失标 proxy 而不是假装有方向', () => {
    expect(cameraFor('overview', 90)).toMatchObject({ rotation: 0, rotationSource: 'fixed', zoom: 14, pitch: 0 })
    expect(cameraFor('street', 90)).toMatchObject({ rotation: 90, rotationSource: 'geometry', zoom: 17, pitch: 45 })
    expect(cameraFor('entrance', null)).toMatchObject({ rotation: 0, rotationSource: 'proxy', zoom: 18, pitch: 60 })
    expect(cameraFor('rivals', 0).layers).toEqual({ poi: true, heat: true, prism: false, path: false })
  })
})

describe('底图控制器', () => {
  it('缺少 TileLayer 或 setLayers 时返回 null', () => {
    expect(createBaseLayerController({}, {})).toBeNull()
    expect(createBaseLayerController({ TileLayer: class {} }, {})).toBeNull()
  })

  it('卫星切标准再切回来，旧图层被销毁且模式如实记录', () => {
    const destroyed: string[] = []
    class Base {
      kind = 'base'
      destroy() {
        destroyed.push(this.kind)
      }
    }
    class Satellite extends Base {
      kind = 'satellite'
    }
    class RoadNet extends Base {
      kind = 'roadnet'
    }
    const TileLayer = Object.assign(class extends Base {}, { Satellite, RoadNet })
    const applied: unknown[][] = []
    const controller = createBaseLayerController({ TileLayer }, { setLayers: (layers: unknown[]) => applied.push(layers) })
    expect(controller).not.toBeNull()
    expect(controller?.setMode('satellite')).toBe(true)
    expect(applied[0]).toHaveLength(2)
    expect(controller?.mode()).toBe('satellite')
    expect(controller?.setMode('standard')).toBe(true)
    expect(applied[1]).toHaveLength(1)
    expect(destroyed).toContain('satellite')
    controller?.destroy()
    expect(destroyed).toContain('base')
  })

  it('setLayers 抛错时不动模式', () => {
    class Base {}
    const controller = createBaseLayerController(
      { TileLayer: Base },
      {
        setLayers: () => {
          throw new Error('boom')
        },
      },
    )
    expect(controller?.setMode('satellite')).toBe(false)
    expect(controller?.mode()).toBe('standard')
  })
})

describe('3D 图层开关', () => {
  it('楼块开关走 setFeatures，且只在调用成功时才认为生效', () => {
    const calls: string[][] = []
    const map = { setFeatures: (features: string[]) => calls.push(features) }
    expect(setBuildingsVisible(map, true)).toBe(true)
    expect(setBuildingsVisible(map, false)).toBe(true)
    expect(calls[0]).toContain('building')
    expect(calls[1]).not.toContain('building')
    expect(setBuildingsVisible({}, true)).toBe(false)
    expect(
      setBuildingsVisible(
        {
          setFeatures: () => {
            throw new Error('boom')
          },
        },
        true,
      ),
    ).toBe(false)
  })

  it('路况图层：类缺失或 add 抛错都返回 null，绝不创建假图层', () => {
    expect(createTrafficLayer({}, {} as unknown as { add: () => void; remove: () => void })).toBeNull()

    const added: unknown[] = []
    const removed: unknown[] = []
    const controller = createTrafficLayer(
      { TileLayer: { Traffic: class {} } },
      { add: (l: unknown) => added.push(l), remove: (l: unknown) => removed.push(l) },
    )
    expect(controller).not.toBeNull()
    expect(controller?.setActive(true)).toBe(true)
    expect(controller?.active()).toBe(true)
    expect(controller?.setActive(false)).toBe(true)
    expect(added).toHaveLength(1)
    expect(removed).toHaveLength(1)
  })

  it('路况 add 失败时如实回报 false，不留下半成品状态', () => {
    const controller = createTrafficLayer(
      { TileLayer: { Traffic: class {} } },
      {
        add: () => {
          throw new Error('no webgl')
        },
        remove: () => {},
      },
    )
    expect(controller?.setActive(true)).toBe(false)
    expect(controller?.active()).toBe(false)
  })
})
