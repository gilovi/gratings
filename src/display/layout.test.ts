import { describe, expect, it } from 'vitest'
import { layout } from './layout'
import type { Row } from '../shared/types'

const rows = (n: number, group: Row['group']): Row[] => Array.from({ length: n }, (_, i) => ({ id: `${group}${i}`, name: 'x', points: 0, rank: i + 1, group }))

describe('layout', () => {
  it('puts the first five on the right and the last five on the left', () => {
    const { slots } = layout([...rows(5, 'top'), ...rows(5, 'bottom')], 1920, 900)
    expect(slots.get('top0')!.x).toBeGreaterThan(slots.get('bottom0')!.x)
    expect(slots.get('top0')!.y).toBe(slots.get('bottom0')!.y)
    expect(slots.get('top1')!.y).toBeGreaterThan(slots.get('top0')!.y)
  })
  it('keeps every size of class inside the screen without overlaps', () => {
    for (const [w, h] of [[1920, 900], [1024, 620], [1280, 560]] as const) {
      for (const n of [1, 5, 12, 25, 35, 40, 60]) {
        const l = layout(rows(n, 'all'), w, h)
        const boxes = [...l.slots.values()]
        for (const s of boxes) {
          expect(s.x).toBeGreaterThanOrEqual(0)
          expect(s.x + l.width).toBeLessThanOrEqual(w + 0.5)
          expect(s.y + l.height).toBeLessThanOrEqual(h + 0.5)
        }
        expect(new Set(boxes.map(s => `${s.x},${s.y}`)).size).toBe(n)
      }
    }
  })
})
