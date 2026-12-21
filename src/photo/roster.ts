import type { Person } from './names'

export interface Word { text: string; x0: number; x1: number; height: number; confidence: number }
export interface RosterRow extends Person { unsure: boolean }
interface Cell { words: Word[]; x0: number; x1: number }

const SURE = 70
const SURNAME_PREFIXES = new Set(['בן', 'בר', 'אבו', 'אל', 'דה', 'אבן'])
const NOT_NAMES = new Set(['רשימת', 'תלמידים', 'תלמידי', 'כיתה', 'כיתת', 'מחנך', 'מחנכת', 'שם', 'משפחה', 'פרטי', 'מספר', 'זהות', 'מין', 'זכר', 'נקבה', 'בית', 'ספר', 'תאריך', 'עמוד', 'סהכ'])
// Only used to guess which side the first names are on; the teacher can swap them.
const FIRST_NAMES = new Set(`אביב אביגיל אבישג אדם אוהד אופיר אופק אור אורי אוריה אורית איילת איתי איתמר איתן אלה אלון אלמוג אלעד אלכסנדרה אמיר אסף אריאל ארבל בניה ברק גיא גל גלי דוד דור דניאל דנה דפנה הדס הדר הילה הלל הראל זיו זוהר חיים חן טליה טל יאיר יהונתן יהודה יהלי יובל יואב יונתן יוסף יעל יעקב יפתח ירדן ישי כפיר לביא ליאור ליאם ליה ליהי לינוי לירון מאיה מוחמד מור מיה מיכאל מיכל מיקה משה מתן נגה נדב נועה נועם נטע ניר נעמה נתנאל עדי עדן עומר עומרי עידו עידן עילי ענבר עמית עפרי פלג צליל רואי רוני רותם רות רז רחל רננה שחר שי שיר שירה שירי שלומי שני שקד שרה תאיר תהל תהילה תום תומר תמר`.split(' '))

const clean = (text: string) => text.replace(/[^א-ת'"׳״-]/g, '').replace(/^['"׳״-]+|["״-]+$/g, '')
const letters = (text: string) => text.replace(/[^א-ת]/g, '')

/** Splits a line into table cells, right to left, wherever the gap is wider than a space could be. */
function cells(line: readonly Word[]): Cell[] {
  const out: Cell[] = []
  for (const word of [...line].sort((a, b) => b.x1 - a.x1)) {
    const cell = out.at(-1)
    if (cell && cell.x0 - word.x1 < word.height) { cell.words.push(word); cell.x0 = Math.min(cell.x0, word.x0) }
    else out.push({ words: [word], x0: word.x0, x1: word.x1 })
  }
  return out
}

const keep = (cell: Cell): Cell => ({
  ...cell,
  words: cell.words.map(w => ({ ...w, text: clean(w.text) })).filter(w => letters(w.text).length > 1 && !NOT_NAMES.has(letters(w.text))),
})
const join = (words: readonly Word[]) => words.map(w => w.text).join(' ')
const row = (first: readonly Word[], last: readonly Word[]): RosterRow => ({
  first: join(first), last: join(last), unsure: !first.length || !last.length || [...first, ...last].some(w => w.confidence < SURE),
})

function headers(line: readonly Cell[]): { first: number; last: number } | null {
  const find = (word: string) => line.findIndex(c => c.words.some(w => letters(w.text) === word))
  const first = find('פרטי'), last = find('משפחה')
  return first >= 0 && last >= 0 && first !== last ? { first, last } : null
}

/** Column whose header lines up with the cell, for right-aligned and for centred tables. */
function column(cell: Cell, heads: readonly Cell[]): number {
  const distance = (h: Cell) => Math.min(Math.abs(h.x1 - cell.x1), Math.abs(h.x0 + h.x1 - cell.x0 - cell.x1) / 2)
  return heads.reduce((best, h, i) => (distance(h) < distance(heads[best]!) ? i : best), 0)
}

/** Do the lines open with the first name? Judged by common first names; ties go to `fallback`. */
function firstNameLeads(edges: readonly { start: string; end: string }[], fallback: boolean): boolean {
  const known = (side: 'start' | 'end') => edges.filter(e => FIRST_NAMES.has(e[side])).length
  const difference = known('start') - known('end')
  return difference ? difference > 0 : fallback
}

/** How many words the leading part of a single run of words takes. */
const leading = (words: readonly string[], firstLeads: boolean) =>
  !firstLeads && words.length > 2 && SURNAME_PREFIXES.has(words[0]!) ? 2 : 1

/** Names typed or pasted by the teacher. Nothing is filtered out. */
export function parseTyped(text: string): RosterRow[] {
  const lines = text.split(/[\n,;]/).map(l => l.trim()).filter(Boolean)
    .map(l => l.split('\t').map(c => c.split(/\s+/).filter(Boolean)).filter(c => c.length))
  const firstLeads = firstNameLeads(lines.map(l => l.flat()).filter(w => w.length > 1).map(w => ({ start: w[0]!, end: w.at(-1)! })), true)
  return lines.map(line => {
    const words = line.flat()
    const split = line.length > 1 ? line[0]!.length : leading(words, firstLeads)
    const [a, b] = [words.slice(0, split).join(' '), words.slice(split).join(' ')]
    return { first: firstLeads || !b ? a : b, last: firstLeads || !b ? b : a, unsure: false }
  })
}

export function parseRoster(lines: readonly (readonly Word[])[]): RosterRow[] {
  const table = lines.map(cells)
  const at = table.findIndex(headers)
  if (at >= 0) {
    const heads = table[at]!
    const { first, last } = headers(heads)!
    return table.slice(at + 1).map(line => {
      const words = (index: number) => line.filter(c => column(c, heads) === index).flatMap(c => keep(c).words)
      return row(words(first), words(last))
    }).filter(r => r.first || r.last)
  }

  // No headers: each row is two cells, or one cell holding the whole name.
  const names = table.map(line => line.map(keep).filter(c => c.words.length)).filter(line => line.flatMap(c => c.words).length > 1)
  const edges = names.map(line => ({ start: line[0]!.words[0]!.text, end: (line[1] ?? line[0]!).words.at(-1)!.text }))
  const firstLeads = firstNameLeads(edges, false)

  return names.map(line => {
    let [a, b] = [line[0]!.words, line[1]?.words ?? []]
    if (!b.length) {
      const split = leading(a.map(w => w.text), firstLeads)
      ;[a, b] = [a.slice(0, split), a.slice(split)]
    }
    return firstLeads ? row(a, b) : row(b, a)
  })
}
