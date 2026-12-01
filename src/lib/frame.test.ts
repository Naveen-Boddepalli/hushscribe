import { describe, expect, it } from 'vitest'
import { frameGeometry } from './frame'

describe('frameGeometry', () => {
  it('keeps 1080p originals as they are', () => {
    const g = frameGeometry(1080, 1920, { aspect: 'original', fit: 'crop', focus: 0.5 })
    expect(g).toMatchObject({ width: 1080, height: 1920, src: { x: 0, y: 0, w: 1080, h: 1920 } })
  })

  it('caps 4K at 1080p', () => {
    const g = frameGeometry(3840, 2160, { aspect: 'original', fit: 'crop', focus: 0.5 })
    expect([g.width, g.height]).toEqual([1920, 1080])
  })

  it('crops landscape to vertical around the focus point', () => {
    const g = frameGeometry(1920, 1080, { aspect: '9:16', fit: 'crop', focus: 0.5 })
    expect(g.src.w).toBeCloseTo(607.5)
    expect(g.src.x).toBeCloseTo((1920 - 607.5) / 2)
    expect(g.width / g.height).toBeCloseTo(9 / 16, 2)
    expect(g.width % 2).toBe(0)
    expect(frameGeometry(1920, 1080, { aspect: '9:16', fit: 'crop', focus: 0 }).src.x).toBe(0)
  })

  it('pads landscape into a vertical frame', () => {
    const g = frameGeometry(1920, 1080, { aspect: '9:16', fit: 'blur', focus: 0.5 })
    expect([g.width, g.height]).toEqual([1080, 1920])
    expect(g.dst.w).toBe(1080)
    expect(g.dst.h).toBeCloseTo(607.5)
    expect(g.dst.y).toBeCloseTo((1920 - 607.5) / 2)
  })

  it('pads vertical into square', () => {
    const g = frameGeometry(1080, 1920, { aspect: '1:1', fit: 'pad', focus: 0.5 })
    expect([g.width, g.height]).toEqual([1080, 1080])
    expect(g.dst.h).toBe(1080)
    expect(g.dst.w).toBeCloseTo(607.5)
  })
})
