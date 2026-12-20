import { describe, expect, it } from 'vitest'
import { displayRows, ranked } from './ranking'
import type { Student } from './types'

const make = (...points: number[]): Student[] => points.map((p, i) => ({ id: `s${i}`, name: `n${String(i).padStart(2, '0')}`, points: p }))
const ids = (rows: { id: string }[]) => rows.map(r => r.id)

describe('ranked', () => {
  it('sorts by points, negatives last', () => {
    expect(ids(ranked(make(-5, 10, 0)))).toEqual(['s1', 's2', 's0'])
  })
  it('gives ties the same rank and orders them by name', () => {
    expect(ranked(make(5, 10, 5, 0)).map(r => [r.id, r.rank])).toEqual([['s1', 1], ['s0', 2], ['s2', 2], ['s3', 4]])
  })
})

describe('displayRows', () => {
  const twelve = make(12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1)
  it('shows five first and five last', () => {
    const rows = displayRows(twelve, 'both')
    expect(ids(rows.filter(r => r.group === 'top'))).toEqual(['s0', 's1', 's2', 's3', 's4'])
    expect(ids(rows.filter(r => r.group === 'bottom'))).toEqual(['s7', 's8', 's9', 's10', 's11'])
  })
  it('never shows a student twice in a small class', () => {
    expect(displayRows(make(7, 6, 5, 4, 3, 2, 1), 'both').map(r => r.group)).toEqual(['top', 'top', 'top', 'top', 'top', 'bottom', 'bottom'])
  })
  it('supports the other views', () => {
    expect(displayRows(twelve, 'all')).toHaveLength(12)
    expect(ids(displayRows(twelve, 'top'))).toEqual(['s0', 's1', 's2', 's3', 's4'])
    expect(ids(displayRows(twelve, 'bottom'))).toEqual(['s7', 's8', 's9', 's10', 's11'])
  })
})
