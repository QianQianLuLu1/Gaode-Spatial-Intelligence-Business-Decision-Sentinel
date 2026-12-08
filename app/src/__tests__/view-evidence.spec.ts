import { describe, expect, it } from 'vitest'
import { PITCH_LIMIT, PITCH_PRESETS, normalizePitch, normalizeRotation, readView } from '@/map/view-evidence'
import { createTrafficLayer, setBuildingsVisible } from '@/map/layers'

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
