import { describe, expect, it } from 'vitest'
import { parseRoster, parseTyped, type Word } from './roster'

/** Cells are [text, right edge]; words inside a cell sit close together. */
function line(...cells: [string, number][]): Word[] {
  return cells.flatMap(([text, right]) => {
    let x = right
    return text.split(' ').map(t => { const word = { text: t, x0: x - t.length * 12, x1: x, height: 24, confidence: 95 }; x = word.x0 - 8; return word })
  })
}
const pairs = (lines: Word[][]) => parseRoster(lines).map(r => [r.first, r.last])

describe('parseRoster', () => {
  it('reads a school table by its headers and ignores the other columns', () => {
    expect(pairs([
      line(['רשימת תלמידים - כיתה ז', 900]),
      line(["מס'", 900], ['ת.ז.', 800], ['שם משפחה', 600], ['שם פרטי', 400], ['עיר', 200]),
      line(['1', 900], ['300000000', 800], ['כהן', 600], ['דניאל', 400], ['חיפה', 200]),
      line(['2', 900], ['300000001', 800], ['בן שושן', 600], ['נועה', 400], ['עכו', 200]),
    ])).toEqual([['דניאל', 'כהן'], ['נועה', 'בן שושן']])
  })
  it('follows the headers when the first name comes first', () => {
    expect(pairs([line(['שם פרטי', 600], ['שם משפחה', 400]), line(['גפן', 600], ['אורן', 400])])).toEqual([['גפן', 'אורן']])
  })
  it('works out the order from common first names when there are no headers', () => {
    expect(pairs([line(['1.', 640], ['כהן דניאל', 600]), line(['2.', 640], ['בן שושן נועה', 600])])).toEqual([['דניאל', 'כהן'], ['נועה', 'בן שושן']])
    expect(pairs([line(['דניאל כהן', 600]), line(['נועה בן שושן', 600])])).toEqual([['דניאל', 'כהן'], ['נועה', 'בן שושן']])
  })
  it('drops noise and cleans stray marks', () => {
    expect(pairs([line(['|', 700], ['כהן,', 600], ['דניאל', 400]), line(['12/5', 600]), line(["ז'", 600], ['2', 500])])).toEqual([['דניאל', 'כהן']])
  })
  it('marks a row that was hard to read', () => {
    const row = line(['כהן', 600], ['דניאל', 400])
    row[1]!.confidence = 40
    expect(parseRoster([row])[0]!.unsure).toBe(true)
  })
})

describe('parseTyped', () => {
  const typed = (text: string) => parseTyped(text).map(r => [r.first, r.last])
  it('takes one student per line, comma or semicolon', () => {
    expect(typed('דניאל כהן\n\nגיא פרץ, זיו;עדי וקנין ')).toEqual([['דניאל', 'כהן'], ['גיא', 'פרץ'], ['זיו', ''], ['עדי', 'וקנין']])
  })
  it('keeps the rest of the line as the surname', () => {
    expect(typed('נועה בן שושן')).toEqual([['נועה', 'בן שושן']])
  })
  it('notices a list with the surname first, also when pasted from a spreadsheet', () => {
    expect(typed('כהן\tדניאל\nבן שושן\tנועה\nפרץ\tגיא')).toEqual([['דניאל', 'כהן'], ['נועה', 'בן שושן'], ['גיא', 'פרץ']])
    expect(typed('כהן דניאל\nבן שושן נועה')).toEqual([['דניאל', 'כהן'], ['נועה', 'בן שושן']])
  })
  it('keeps every name as typed, in any language', () => {
    expect(typed('Maya O\'Neil\nדניאל כ')).toEqual([['Maya', "O'Neil"], ['דניאל', 'כ']])
  })
})
