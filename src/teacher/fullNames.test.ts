import { describe, expect, it } from 'vitest'
import { fullNameOf, matchExisting, matches, storageKey } from './fullNames'

describe('matches', () => {
  it('finds a student by surname although the board shows only the first name', () => {
    expect(matches('פרידמן', 'יונתן', 'יונתן פרידמן')).toBe(true)
    expect(matches('פריד', 'יונתן', 'יונתן פרידמן')).toBe(true)
    expect(matches('כהן', 'יונתן', 'יונתן פרידמן')).toBe(false)
  })
  it('accepts the words in any order', () => {
    expect(matches('בן שושן אלכס', 'אלכסנדרה', 'אלכסנדרה בן שושן')).toBe(true)
  })
  it('finds a nickname, and works without a full name', () => {
    expect(matches('גילי', 'גילי', 'אביגיל סויסה')).toBe(true)
    expect(matches('אבי', 'אביגיל', undefined)).toBe(true)
  })
  it('ignores hyphens, quote marks and extra spaces', () => {
    expect(matches(' מרים ', 'אלכס', 'אלכסנדרה-מרים כץ')).toBe(true)
    expect(matches("ג'ורג", 'ג׳ורג׳', undefined)).toBe(true)
  })
  it('shows everyone for an empty search', () => {
    expect(matches('  ', 'גיא', undefined)).toBe(true)
  })
})

describe('matchExisting', () => {
  const s = (...names: string[]) => names.map(name => ({ id: name, name }))
  const p = (first: string, last: string) => ({ first, last })
  it('links photographed names to students already in the class', () => {
    expect(matchExisting([p('דניאל', 'כהן'), p('דניאל', 'כץ'), p('איתן', 'לוי')], s('דניאל כה', 'דניאל כץ', 'איתן')))
      .toEqual({ 'דניאל כה': 'דניאל כהן', 'דניאל כץ': 'דניאל כץ', איתן: 'איתן לוי' })
  })
  it('skips anyone it cannot tell apart', () => {
    expect(matchExisting([p('נועה', 'לוי'), p('נועה', 'כץ')], s('נועה', 'גיא'))).toEqual({})
    expect(matchExisting([p('נועה', 'לוי')], s('נועה', 'נועה ל'))).toEqual({})
  })
})

describe('storageKey', () => {
  it('keeps the names saved so far, and separates other teachers', () => {
    expect(storageKey('main')).toBe('fullNames')
    expect(storageKey('K7')).not.toBe(storageKey('main'))
  })
})

describe('fullNameOf', () => {
  it('is the stored name, or the name as typed', () => {
    expect(fullNameOf({ a: 'יונתן פרידמן' }, { id: 'a', name: 'יוני' })).toBe('יונתן פרידמן')
    expect(fullNameOf({}, { id: 'a', name: 'יונתן' })).toBe('יונתן')
  })
})
