import { describe, expect, it } from 'vitest'
import { displayRows } from '../shared/ranking'
import type { View } from '../shared/types'
import { FALLS, overtake, RISES, shuffled } from './shows'

describe('shuffled', () => {
  it('plays every show once before any repeats', () => {
    for (const shows of [RISES, FALLS]) {
      const next = shuffled<string>(shows)
      for (let round = 0; round < 20; round++) {
        expect(new Set(shows.map(() => next())).size).toBe(shows.length)
      }
    }
  })
  it('never plays the same show twice in a row', () => {
    const next = shuffled(['a', 'b', 'c'])
    let last = next()
    for (let i = 0; i < 500; i++) {
      const show = next()
      expect(show).not.toBe(last)
      last = show
    }
  })
  it('does not always use the same order', () => {
    const orders = new Set(Array.from({ length: 50 }, () => { const next = shuffled<string>(RISES); return RISES.map(() => next()).join() }))
    expect(orders.size).toBeGreaterThan(5)
  })
})

describe('overtake', () => {
  type Points = Record<string, number>
  const rows = (points: Points, view: View = 'both') => displayRows(Object.entries(points).map(([id, p]) => ({ id, name: id, points: p })), view, 0)
  const change = (before: Points, after: Points, view?: View) => {
    const deltas = Object.fromEntries(Object.keys(after).map(id => [id, after[id]! - (before[id] ?? 0)]).filter(([, d]) => d))
    return overtake(rows(before, view), rows(after, view), deltas)
  }
  it('is a fight between the new leader and the one before', () => {
    expect(change({ a: 50, b: 40, c: 10 }, { a: 50, b: 55, c: 10 })).toEqual({ winner: 'b', loser: 'a' })
  })
  it('needs more points, not the same', () => {
    expect(change({ a: 50, b: 40 }, { a: 50, b: 50 })).toBeNull()
  })
  it('comes when a tie for the first place is broken upwards', () => {
    expect(change({ a: 50, b: 50 }, { a: 50, b: 55 })).toEqual({ winner: 'b', loser: 'a' })
  })
  it('includes a student who was not on the board', () => {
    const others = { a: 50, b: 45, c: 40, d: 35, e: 30, f: 25, g: 20, h: 15, i: 10, j: 8, k: 6 }
    expect(change(others, { ...others, f: 60 })).toEqual({ winner: 'f', loser: 'a' })
  })
  it('is not for a leader who gets further ahead, or who leads because another one fell', () => {
    expect(change({ a: 50, b: 40 }, { a: 60, b: 40 })).toBeNull()
    expect(change({ a: 50, b: 40 }, { a: 30, b: 40 })).toBeNull()
  })
  it('needs someone to beat, on this screen', () => {
    expect(change({ a: 0, b: 0 }, { a: 5, b: 0 })).toBeNull()
    expect(change({ a: -5, b: -10 }, { a: -5, b: 5 })).toBeNull()
    expect(change({ a: 50, b: 40 }, { b: 55 })).toBeNull()
  })
  it('is not for two who pass the leader together and tie', () => {
    expect(change({ a: 50, b: 40, c: 40 }, { a: 50, b: 60, c: 60 })).toBeNull()
  })
})
