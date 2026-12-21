import { beforeEach, describe, expect, it } from 'vitest'
import { apply, emptyState } from '../shared/board'
import type { Command, TeacherState } from '../shared/types'
import { cleanConfig, DEFAULTS, IdleLock, penaltyFor, raisesPoints } from './guard'

const MIN = 60_000

describe('IdleLock', () => {
  let now: number
  let store: Map<string, string>
  const storage = () => ({ getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
  const make = () => new IdleLock(storage(), () => 2 * MIN, () => now)
  beforeEach(() => { now = 1_000_000; store = new Map() })

  it('stays open while the computer is in use', () => {
    const lock = make()
    lock.unlock()
    for (let i = 0; i < 10; i++) { now += MIN; lock.activity(); expect(lock.locked()).toBe(false) }
  })
  it('locks after two idle minutes, and moving the mouse does not open it', () => {
    const lock = make()
    lock.unlock()
    now += 2 * MIN + 1
    lock.activity()
    now += 1000
    lock.activity()
    expect(lock.locked()).toBe(true)
    lock.unlock()
    expect(lock.locked()).toBe(false)
  })
  it('survives a reload', () => {
    const lock = make()
    lock.unlock()
    now += 3 * MIN
    lock.activity()
    expect(make().locked()).toBe(true)
  })
  it('notices idle time that passed while the page was closed', () => {
    make().unlock()
    now += 3 * MIN
    expect(make().locked()).toBe(true)
  })
  it('starts locked when nothing is known', () => {
    expect(make().locked()).toBe(true)
  })
  it('counts use of other programs once the whole computer is tracked', () => {
    const lock = make()
    lock.unlock()
    lock.wholeComputer = true
    now += 10 * MIN
    lock.activity()
    expect(lock.locked()).toBe(false)
    lock.lock()
    lock.activity()
    expect(lock.locked()).toBe(true)
  })
})

describe('what needs a fingerprint', () => {
  let n = 0
  const env = { newId: () => `id${++n}`, newCode: () => 'CODE', now: () => '' }
  let state: TeacherState
  const run = (c: Command) => { state = apply(state, c, env) }
  const room = () => state.classes[0]!
  const add = (delta: number, count = 1): Command => ({ type: 'addPoints', classId: room().id, studentIds: room().students.slice(0, count).map(s => s.id), delta })
  beforeEach(() => {
    state = emptyState()
    run({ type: 'addClass', name: 'ז' })
    run({ type: 'addStudents', classId: room().id, names: ['א', 'ב', 'ג'] })
  })

  it('is adding points, not taking them away', () => {
    expect(raisesPoints(add(5), state)).toBe(true)
    expect(raisesPoints(add(-5), state)).toBe(false)
    expect(raisesPoints({ type: 'setView', classId: room().id, view: 'all' }, state)).toBe(false)
  })
  it('includes undoing a deduction, but not undoing an award', () => {
    run(add(5))
    expect(raisesPoints({ type: 'undo', classId: room().id }, state)).toBe(false)
    run(add(-30))
    expect(raisesPoints({ type: 'undo', classId: room().id }, state)).toBe(true)
  })
  it('includes a reset that would wipe out a negative score', () => {
    expect(raisesPoints({ type: 'reset', classId: room().id }, state)).toBe(false)
    run(add(-30))
    expect(raisesPoints({ type: 'reset', classId: room().id }, state)).toBe(true)
  })
  it('fines the one student who was given points, and nobody when it is unclear who tried', () => {
    expect(penaltyFor(add(5), 30)).toEqual({ ...add(5), delta: -30 })
    expect(penaltyFor(add(5, 2), 30)).toBeNull()
    expect(penaltyFor({ type: 'undo', classId: room().id }, 30)).toBeNull()
    expect(penaltyFor(add(5), 0)).toBeNull()
  })
})

describe('cleanConfig', () => {
  it('uses the defaults: off, 2 minutes, 15 seconds, 30 points', () => {
    expect(cleanConfig(null)).toEqual(DEFAULTS)
    expect(DEFAULTS).toMatchObject({ credential: '', idleMinutes: 2, waitSeconds: 15, penalty: 30 })
  })
  it('keeps numbers in range', () => {
    expect(cleanConfig({ idleMinutes: 0, waitSeconds: 9999, penalty: -4, alarmSeconds: 'x' })).toMatchObject({ idleMinutes: 1, waitSeconds: 120, penalty: 0, alarmSeconds: DEFAULTS.alarmSeconds })
  })
})
