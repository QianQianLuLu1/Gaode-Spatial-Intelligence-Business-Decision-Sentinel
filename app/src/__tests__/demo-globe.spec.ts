import { describe, expect, it } from 'vitest'
import { lonLatToXY, polygonsOf, ringPoints, ringSpan } from '@/demo/globe/projection'
import { demoPalette } from '@/demo/globe/palette'

describe('demo globe projection', () => {
  it('等距圆柱四角与中心对齐', () => {
    expect(lonLatToXY(-180, 90, 2048, 1024)).toEqual([0, 0])
    expect(lonLatToXY(180, -90, 2048, 1024)).toEqual([2048, 1024])
    expect(lonLatToXY(0, 0, 2048, 1024)).toEqual([1024, 512])
  })

  it('反子午线环先平移到 0–360，再靠 dx=-w 拉回画布', () => {
    const ring: Array<[number, number]> = [[-170, 0], [170, 0], [170, 10], [-170, 10]]
    expect(ringSpan(ring)).toBeGreaterThan(180)
    const shifted = ringPoints(ring, 2048, 1024, 0, true)
    expect(shifted[0][0]).toBeGreaterThan(2048)
    const back = ringPoints(ring, 2048, 1024, -2048, true)
    expect(back[0][0]).toBeLessThan(2048 * 0.1)
  })

  it('Polygon / MultiPolygon 展平，非法几何返回空', () => {
    const poly = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1]]] }
    expect(polygonsOf(poly)).toHaveLength(1)
    const multi = { type: 'MultiPolygon', coordinates: [poly.coordinates, poly.coordinates] }
    expect(polygonsOf(multi)).toHaveLength(2)
    expect(polygonsOf({ type: 'Point', coordinates: [0, 0] })).toEqual([])
    expect(polygonsOf(null)).toEqual([])
  })

  it('深浅两套调色板关键色齐备且不同', () => {
    const dark = demoPalette('dark')
    const light = demoPalette('light')
    for (const key of ['ocean', 'land', 'line', 'grid', 'space', 'beacon', 'beaconRing'] as const) {
      expect(dark[key]).toMatch(/^#|^rgba/)
      expect(light[key]).toMatch(/^#|^rgba/)
    }
    expect(dark.ocean).not.toBe(light.ocean)
  })
})
