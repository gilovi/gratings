import { describe, expect, it } from 'vitest'
import { clear, NONE, restore, shortcutOf, toggle } from './marks'

const mark = (...ids: string[]) => ids.reduce(toggle, NONE)
const picked = (marks: { picked: ReadonlySet<string> }) => [...marks.picked].sort()

describe('marks', () => {
  it('marks a student, and a second click unmarks', () => {
    expect(picked(mark('a', 'b'))).toEqual(['a', 'b'])
    expect(picked(mark('a', 'b', 'a'))).toEqual(['b'])
  })
  it('brings back the students marked before the cancel', () => {
    const cancelled = clear(mark('a', 'b'))
    expect(picked(cancelled)).toEqual([])
    expect(picked(restore(cancelled))).toEqual(['a', 'b'])
  })
  it('still brings them back after cancelling twice', () => {
    expect(picked(restore(clear(clear(mark('a', 'b')))))).toEqual(['a', 'b'])
  })
  it('keeps students marked since the cancel', () => {
    expect(picked(restore(toggle(clear(mark('a', 'b')), 'c')))).toEqual(['a', 'b', 'c'])
  })
  it('restores only once', () => {
    const restored = restore(clear(mark('a', 'b')))
    expect(picked(restore(toggle(restored, 'a')))).toEqual(['b'])
  })
  it('does nothing when no marks were cancelled', () => {
    expect(picked(restore(mark('a')))).toEqual(['a'])
    expect(picked(restore(NONE))).toEqual([])
  })
})

describe('shortcutOf', () => {
  const press = (key: string, code: string, mods = {}) => shortcutOf({ key, code, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods })
  it('cancels on Escape', () => {
    expect(press('Escape', 'Escape')).toBe('clear')
  })
  it('restores on Ctrl+Z, on a Hebrew keyboard layout and on a Mac too', () => {
    expect(press('z', 'KeyZ', { ctrlKey: true })).toBe('restore')
    expect(press('ז', 'KeyZ', { ctrlKey: true })).toBe('restore')
    expect(press('z', 'KeyZ', { metaKey: true })).toBe('restore')
  })
  it('ignores other keys', () => {
    expect(press('z', 'KeyZ')).toBeNull()
    expect(press('Z', 'KeyZ', { ctrlKey: true, shiftKey: true })).toBeNull()
    expect(press('a', 'KeyA', { ctrlKey: true })).toBeNull()
  })
})
