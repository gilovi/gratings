import { beforeEach, describe, expect, it } from 'vitest'
import { addBaseline, apply, changesToday, CommandError, emptyState, parseCommand, scoreChanges, toDisplay, todayOf } from './board'
import type { Command, TeacherState } from './types'

let n = 0
const env = { newId: () => `id${++n}`, newCode: () => `CODE${++n}`, now: () => '2026-12-20T08:00:00.000Z' }
let state: TeacherState
const run = (c: Command) => { state = apply(state, c, env) }
const room = () => state.classes[0]!
const points = () => Object.fromEntries(room().students.map(s => [s.name, s.points]))
const idOf = (name: string) => room().students.find(s => s.name === name)!.id

beforeEach(() => {
  n = 0
  state = emptyState()
  run({ type: 'addClass', name: 'ז1' })
  run({ type: 'addStudents', classId: room().id, names: ['אבי', 'בני', 'גיל'] })
})

describe('points', () => {
  it('starts at 0, can go negative, and scores several students at once', () => {
    run({ type: 'addPoints', classId: room().id, studentIds: [idOf('אבי')], delta: -5 })
    run({ type: 'addPoints', classId: room().id, studentIds: [idOf('אבי'), idOf('גיל')], delta: 10 })
    expect(points()).toEqual({ אבי: 5, בני: 0, גיל: 10 })
  })
  it('counts a student listed twice only once', () => {
    run({ type: 'addPoints', classId: room().id, studentIds: [idOf('אבי'), idOf('אבי')], delta: 5 })
    expect(points()['אבי']).toBe(5)
  })
  it('undoes actions one at a time, even after a student was deleted', () => {
    run({ type: 'addPoints', classId: room().id, studentIds: [idOf('אבי'), idOf('בני')], delta: 5 })
    run({ type: 'addPoints', classId: room().id, studentIds: [idOf('אבי')], delta: 5 })
    run({ type: 'undo', classId: room().id })
    expect(points()).toEqual({ אבי: 5, בני: 5, גיל: 0 })
    run({ type: 'deleteStudent', classId: room().id, studentId: idOf('בני') })
    run({ type: 'undo', classId: room().id })
    expect(points()).toEqual({ אבי: 0, גיל: 0 })
  })
  it('does not mutate the previous state', () => {
    const before = structuredClone(state)
    const old = state
    run({ type: 'addPoints', classId: room().id, studentIds: [idOf('אבי')], delta: 5 })
    expect(old).toEqual(before)
  })
})

describe('reset', () => {
  it('archives the table and zeroes only that class', () => {
    run({ type: 'addClass', name: 'ח2' })
    const other = state.classes[1]!.id
    run({ type: 'addStudents', classId: other, names: ['דנה'] })
    run({ type: 'addPoints', classId: other, studentIds: [state.classes[1]!.students[0]!.id], delta: 5 })
    run({ type: 'addPoints', classId: room().id, studentIds: [idOf('בני')], delta: 15 })
    run({ type: 'reset', classId: room().id })
    expect(points()).toEqual({ אבי: 0, בני: 0, גיל: 0 })
    expect(room().archives[0]!.rows[0]).toEqual({ name: 'בני', points: 15 })
    expect(state.classes[1]!.students[0]!.points).toBe(5)
  })
  it('can be undone, removing its archive', () => {
    run({ type: 'addPoints', classId: room().id, studentIds: [idOf('בני')], delta: 15 })
    run({ type: 'reset', classId: room().id })
    run({ type: 'undo', classId: room().id })
    expect(points()['בני']).toBe(15)
    expect(room().archives).toEqual([])
  })
})

describe('parseCommand', () => {
  it('rejects malformed input', () => {
    for (const bad of [null, {}, { type: 'nope' }, { type: 'setStep', step: 0 }, { type: 'setStep', step: 2.5 },
      { type: 'addPoints', classId: 'a', studentIds: ['x'], delta: '5' }, { type: 'addPoints', classId: 'a', studentIds: [], delta: 5 },
      { type: 'setView', classId: 'a', view: 'x' }, { type: 'addClass', name: '  ' },
      { type: 'setVacations', vacations: [{ from: '2027-02-02', to: '2027-02-01' }] }]) {
      expect(() => parseCommand(bad), JSON.stringify(bad)).toThrow(CommandError)
    }
  })
  it('trims names and drops blank lines', () => {
    expect(parseCommand({ type: 'addStudents', classId: 'a', names: [' אבי ', '', 'בני'] })).toEqual({ type: 'addStudents', classId: 'a', names: ['אבי', 'בני'] })
  })
  it('fails on an unknown class', () => {
    expect(() => run({ type: 'reset', classId: 'missing' })).toThrow(CommandError)
  })
})

describe('toDisplay', () => {
  it('reports who gained or lost, including a student who just dropped off the screen', () => {
    run({ type: 'addStudents', classId: room().id, names: ['דנה', 'הדס', 'ורד', 'זיו'] })
    for (const s of room().students.slice(1, 6)) run({ type: 'addPoints', classId: room().id, studentIds: [s.id], delta: 10 })
    run({ type: 'addPoints', classId: room().id, studentIds: [idOf('אבי')], delta: 20 })
    run({ type: 'setView', classId: room().id, view: 'top' })
    const before = room()
    const avi = idOf('אבי')
    run({ type: 'addPoints', classId: before.id, studentIds: [avi], delta: -20 })
    const shown = toDisplay(state, room(), before)
    expect(shown.rows.some(r => r.id === avi)).toBe(false)
    expect(shown.deltas).toEqual({ [avi]: -20 })
    expect(toDisplay(state, room()).deltas).toEqual({})
  })
})

describe('baseline', () => {
  const everyone = () => room().students.map(s => s.id)
  const shown = () => toDisplay(state, room()).rows.map(r => r.name)
  const award = (studentIds: string[], delta: number) => run({ type: 'addPoints', classId: room().id, studentIds, delta })

  it('follows points given to the whole class, so only the others are shown', () => {
    expect(shown()).toEqual([])
    award(everyone(), 10)
    expect(shown()).toEqual([])
    award([idOf('אבי')], 5)
    award([idOf('גיל')], -10)
    expect(shown()).toEqual(['אבי', 'גיל'])
    award([idOf('אבי')], -5)
    expect(shown()).toEqual(['גיל'])
  })
  it('gives a new student the baseline', () => {
    award(everyone(), 10)
    run({ type: 'addStudents', classId: room().id, names: ['דנה'] })
    expect(points()['דנה']).toBe(10)
    expect(shown()).toEqual([])
    run({ type: 'undo', classId: room().id })
    expect(points()).toEqual({ אבי: 0, בני: 0, גיל: 0, דנה: 0 })
    expect(shown()).toEqual([])
  })
  it('goes back to 0 on reset, and returns when the reset is undone', () => {
    award(everyone(), 10)
    run({ type: 'reset', classId: room().id })
    expect(room().base).toBe(0)
    expect(shown()).toEqual([])
    run({ type: 'undo', classId: room().id })
    expect(room().base).toBe(10)
    expect(shown()).toEqual([])
  })
})

describe('addBaseline', () => {
  it('recovers the baseline of a class saved before baselines existed', () => {
    const all = room().students.map(s => s.id)
    const award = (studentIds: string[], delta: number) => run({ type: 'addPoints', classId: room().id, studentIds, delta })
    award(all, 20)
    run({ type: 'reset', classId: room().id })
    award(all, 10)
    award([all[0]!], 5)
    const expected = structuredClone(room())
    const old = structuredClone(room()) as Partial<typeof expected>
    delete old.base
    for (const entry of old.undo!) delete entry.base
    const restored = addBaseline(old as typeof expected)
    expect(restored.base).toBe(10)
    expect(restored.undo.map(u => u.base)).toEqual(expected.undo.map(u => u.base))
    expect(addBaseline(expected)).toEqual(expected)
  })
})

describe('points given today', () => {
  let time: string
  const at = (c: Command) => { state = apply(state, c, { ...env, now: () => time }) }
  const give = (name: string, delta: number) => at({ type: 'addPoints', classId: room().id, studentIds: [idOf(name)], delta })
  const today = (name: string, day = '2026-12-20') => todayOf(room(), idOf(name), day)
  beforeEach(() => { time = '2026-12-20T08:00:00.000Z' })

  it('adds up what was gained and what was lost separately', () => {
    give('אבי', 5); give('אבי', 10); give('אבי', -5)
    expect(today('אבי')).toEqual({ gained: 15, lost: 5 })
    expect(today('בני')).toEqual({ gained: 0, lost: 0 })
  })
  it('starts over at midnight in Israel', () => {
    give('אבי', 5)
    time = '2026-12-20T22:30:00.000Z'
    expect(today('אבי', '2026-12-21')).toEqual({ gained: 0, lost: 0 })
    give('אבי', -5)
    expect(today('אבי', '2026-12-21')).toEqual({ gained: 0, lost: 5 })
  })
  it('takes back an undone action, but only one made today', () => {
    give('אבי', 5)
    time = '2026-12-21T08:00:00.000Z'
    give('אבי', 10); give('אבי', -5)
    at({ type: 'undo', classId: room().id })
    expect(today('אבי', '2026-12-21')).toEqual({ gained: 10, lost: 0 })
    at({ type: 'undo', classId: room().id })
    at({ type: 'undo', classId: room().id })
    expect(today('אבי', '2026-12-21')).toEqual({ gained: 0, lost: 0 })
  })
  it('is not changed by a reset or by undoing it', () => {
    give('אבי', 15)
    at({ type: 'reset', classId: room().id })
    expect(today('אבי')).toEqual({ gained: 15, lost: 0 })
    at({ type: 'undo', classId: room().id })
    expect(today('אבי')).toEqual({ gained: 15, lost: 0 })
  })
  it('works for classes and actions saved before it existed', () => {
    give('אבי', 5)
    delete room().today
    delete room().undo.at(-1)!.day
    expect(today('אבי')).toEqual({ gained: 0, lost: 0 })
    at({ type: 'undo', classId: room().id })
    expect(today('אבי')).toEqual({ gained: 0, lost: 0 })
  })
  it('never reaches the projector', () => {
    give('אבי', 5)
    expect(JSON.stringify(toDisplay(state, room()))).not.toContain('gained')
    expect(toDisplay(state, room())).not.toHaveProperty('today')
  })
})

describe('scoreChanges, for the permanent daily history', () => {
  let time: string
  const now = () => ({ ...env, now: () => time })
  const at = (c: Command) => { const changes = scoreChanges(state, c, now()); state = apply(state, c, now()); return changes }
  const give = (delta: number, ...names: string[]): Command => ({ type: 'addPoints', classId: room().id, studentIds: names.map(idOf), delta })
  beforeEach(() => { time = '2026-12-20T08:00:00.000Z' })

  it('has one line for each student who was scored', () => {
    expect(at(give(5, 'אבי', 'בני', 'אבי'))).toEqual([
      { day: '2026-12-20', studentId: idOf('אבי'), gained: 5, lost: 0 },
      { day: '2026-12-20', studentId: idOf('בני'), gained: 5, lost: 0 },
    ])
    expect(at(give(-5, 'גיל'))).toEqual([{ day: '2026-12-20', studentId: idOf('גיל'), gained: 0, lost: 5 }])
  })
  it('corrects the original day when an action is undone later', () => {
    at(give(5, 'אבי'))
    at(give(-10, 'בני'))
    time = '2026-12-21T08:00:00.000Z'
    expect(at({ type: 'undo', classId: room().id })).toMatchObject([{ day: '2026-12-20', studentId: idOf('בני'), gained: 0, lost: -10 }])
    expect(at({ type: 'undo', classId: room().id })).toMatchObject([{ day: '2026-12-20', studentId: idOf('אבי'), gained: -5, lost: 0 }])
  })
  it('ignores a reset, its undo, and everything that is not points', () => {
    at(give(5, 'אבי'))
    expect(at({ type: 'reset', classId: room().id })).toEqual([])
    expect(at({ type: 'undo', classId: room().id })).toEqual([])
    expect(at({ type: 'setStep', step: 3 })).toEqual([])
  })
})

describe('taking back one student\'s changes from today', () => {
  const DAY1 = '2026-12-20', DAY2 = '2026-12-21'
  let time: string
  const now = () => ({ ...env, now: () => time })
  const at = (c: Command) => { const changes = scoreChanges(state, c, now()); state = apply(state, c, now()); return changes }
  const give = (delta: number, ...names: string[]) => at({ type: 'addPoints', classId: room().id, studentIds: names.map(idOf), delta })
  const changes = (name: string, day = DAY1) => changesToday(room(), idOf(name), day)
  const deltas = (name: string, day = DAY1) => changes(name, day).map(c => c.delta)
  const takeBack = (name: string, ...actionIds: string[]) => at({ type: 'takeBack', classId: room().id, studentId: idOf(name), actionIds })
  beforeEach(() => { time = `${DAY1}T08:00:00.000Z` })

  it('lists only that student\'s changes from today, newest first', () => {
    give(5, 'אבי')
    time = `${DAY2}T08:00:00.000Z`
    give(10, 'אבי', 'בני'); give(-5, 'אבי'); give(20, 'גיל')
    expect(deltas('אבי', DAY2)).toEqual([-5, 10])
  })
  it('takes back an older change and leaves the later ones', () => {
    give(5, 'אבי'); give(-10, 'אבי'); give(20, 'בני')
    takeBack('אבי', changes('אבי')[1]!.id)
    expect(points()).toEqual({ אבי: -10, בני: 20, גיל: 0 })
    expect(deltas('אבי')).toEqual([-10])
    expect(todayOf(room(), idOf('אבי'), DAY1)).toEqual({ gained: 0, lost: 10 })
  })
  it('can take back several at once, and corrects the permanent history', () => {
    give(5, 'אבי'); give(-10, 'אבי')
    const lines = takeBack('אבי', ...changes('אבי').map(c => c.id))
    expect(lines.reduce((sum, l) => sum + l.gained, 0)).toBe(-5)
    expect(lines.reduce((sum, l) => sum + l.lost, 0)).toBe(-10)
    expect(points()['אבי']).toBe(0)
  })
  it('leaves the rest of the group, and undoing the action later does not touch the student again', () => {
    give(5, 'אבי', 'בני')
    takeBack('אבי', changes('אבי')[0]!.id)
    expect(points()).toEqual({ אבי: 0, בני: 5, גיל: 0 })
    expect(room().undo.at(-1)!.label).toContain('בני')
    at({ type: 'undo', classId: room().id })
    expect(points()).toEqual({ אבי: 0, בני: 0, גיל: 0 })
  })
  it('works on points given to the whole class', () => {
    give(10, 'אבי', 'בני', 'גיל')
    takeBack('אבי', changes('אבי')[0]!.id)
    expect(points()).toEqual({ אבי: 0, בני: 10, גיל: 10 })
    at({ type: 'undo', classId: room().id })
    expect(points()).toEqual({ אבי: 0, בני: 0, גיל: 0 })
    expect(room().base).toBe(0)
  })
  it('removes an action with nothing left in it from the undo list', () => {
    give(5, 'אבי')
    takeBack('אבי', changes('אבי')[0]!.id)
    expect(room().undo).toEqual([])
  })
  it('refuses a change that was already taken back, or is not from today', () => {
    give(5, 'אבי', 'בני')
    const id = changes('אבי')[0]!.id
    takeBack('אבי', id)
    expect(() => takeBack('אבי', id)).toThrow(CommandError)
    time = `${DAY2}T08:00:00.000Z`
    expect(() => takeBack('בני', id)).toThrow(CommandError)
    expect(points()['בני']).toBe(5)
  })
  it('does not reach changes from before a reset, unless the reset is undone', () => {
    give(5, 'אבי')
    at({ type: 'reset', classId: room().id })
    expect(deltas('אבי')).toEqual([])
    at({ type: 'undo', classId: room().id })
    expect(deltas('אבי')).toEqual([5])
  })
  it('still reaches the first change of a busy day', () => {
    give(7, 'אבי')
    for (let i = 0; i < 150; i++) give(1, 'בני')
    expect(deltas('אבי')).toEqual([7])
  })
  it('validates the request', () => {
    const ok = { type: 'takeBack', classId: 'c', studentId: 's', actionIds: ['a'] }
    expect(parseCommand(ok)).toEqual(ok)
    expect(() => parseCommand({ ...ok, actionIds: [] })).toThrow(CommandError)
    expect(() => parseCommand({ ...ok, actionIds: [1] })).toThrow(CommandError)
  })
})
