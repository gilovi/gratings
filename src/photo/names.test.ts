import { describe, expect, it } from 'vitest'
import { shortNames } from './names'

const p = (full: string) => { const [first = '', last = ''] = full.split('|'); return { first, last } }
const short = (people: string[], existing: string[] = []) => shortNames(people.map(p), existing)

describe('shortNames', () => {
  it('uses the first name alone when it is unique', () => {
    expect(short(['איתן|לוי', 'נועה|לוי'])).toEqual(['איתן', 'נועה'])
  })
  it('adds only as many surname letters as it takes to tell students apart', () => {
    expect(short(['דניאל|כהן', 'דניאל|כץ', 'דניאל|לוי'])).toEqual(['דניאל כה', 'דניאל כץ', 'דניאל ל'])
  })
  it('handles a surname that begins another one', () => {
    expect(short(['נועה|לוי', 'נועה|לוינסון'])).toEqual(['נועה לוי', 'נועה לוינ'])
  })
  it('does not end on the space inside a surname', () => {
    expect(short(['רון|בן שושן', 'רון|בן דוד', 'רון|כץ'])).toEqual(['רון בן ש', 'רון בן ד', 'רון כ'])
  })
  it('avoids names already in the class', () => {
    expect(short(['דניאל|כהן', 'גיא|פרץ'], ['דניאל', 'מאיה'])).toEqual(['דניאל כ', 'גיא'])
    expect(short(['דניאל|כץ'], ['דניאל כ'])).toEqual(['דניאל כץ'])
  })
  it('numbers students who cannot be told apart', () => {
    expect(short(['דניאל|כהן', 'דניאל|כהן'])).toEqual(['דניאל כהן', 'דניאל כהן 2'])
    expect(short(['דניאל|', 'דניאל|'])).toEqual(['דניאל', 'דניאל 2'])
  })
  it('falls back to the surname, and leaves an empty row empty', () => {
    expect(short(['|כהן', '|'])).toEqual(['כהן', ''])
  })
})
