import { beforeEach, describe, expect, it } from 'vitest'
import type { Command } from '../shared/types'
import { cleanConfig, deadlineFor, DEFAULTS, IdleLock, penaltyFor } from './guard'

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

describe('penaltyFor', () => {
  const add = (delta: number, ...studentIds: string[]): Command => ({ type: 'addPoints', classId: 'c', studentIds, delta })
  const config = { ...DEFAULTS, penalty: 30 }
  it('fines the one student who was given points', () => {
    expect(penaltyFor(add(5, 'a'), config)).toEqual(add(-30, 'a'))
  })
  it('fines nobody for other changes, or when it is unclear who tried', () => {
    expect(penaltyFor(add(-5, 'a'), config)).toBeNull()
    expect(penaltyFor(add(5, 'a', 'b'), config)).toBeNull()
    expect(penaltyFor({ type: 'undo', classId: 'c' }, config)).toBeNull()
    expect(penaltyFor(null, config)).toBeNull()
  })
  it('can be turned off', () => {
    expect(penaltyFor(add(5, 'a'), { ...config, fine: false })).toBeNull()
    expect(penaltyFor(add(5, 'a'), { ...config, penalty: 0 })).toBeNull()
  })
})

describe('deadlineFor', () => {
  const one: Command = { type: 'addPoints', classId: 'c', studentIds: ['a'], delta: 5 }
  const undo: Command = { type: 'undo', classId: 'c' }
  it('counts down when an alarm or a fine follows', () => {
    expect(deadlineFor(undo, DEFAULTS, 1000)).toBe(11_000)
    expect(deadlineFor(one, { ...DEFAULTS, alarm: false }, 1000)).toBe(11_000)
  })
  it('has no countdown when nothing would happen at its end', () => {
    expect(deadlineFor(one, { ...DEFAULTS, alarm: false, fine: false }, 1000)).toBeNull()
    expect(deadlineFor(undo, { ...DEFAULTS, alarm: false }, 1000)).toBeNull()
    expect(deadlineFor(null, { ...DEFAULTS, alarm: false }, 1000)).toBeNull()
  })
})

describe('cleanConfig', () => {
  it('uses the defaults: off, 1 minute, 10 seconds, 30 points', () => {
    expect(cleanConfig(null)).toEqual(DEFAULTS)
    expect(DEFAULTS).toMatchObject({ credential: '', idleMinutes: 1, waitSeconds: 10, penalty: 30 })
  })
  it('keeps numbers in range', () => {
    expect(cleanConfig({ idleMinutes: 0, waitSeconds: 9999, penalty: -4, alarmSeconds: 'x' })).toMatchObject({ idleMinutes: 1, waitSeconds: 120, penalty: 0, alarmSeconds: DEFAULTS.alarmSeconds })
  })
  it('has the alarm and the fine on unless turned off, also in settings saved before they were optional', () => {
    expect(cleanConfig({ credential: 'x', penalty: 20 })).toMatchObject({ alarm: true, fine: true, penalty: 20 })
    expect(cleanConfig({ alarm: false, fine: false })).toMatchObject({ alarm: false, fine: false })
  })
})
