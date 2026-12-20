import type { DateRange } from './types'

export interface Reminder { kind: 'tomorrow' | 'today'; rewardDate: string }

const hebrewFormat = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long', timeZone: 'UTC' })
const localFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' })

/** Today's date in Israel, YYYY-MM-DD. */
export const todayInIsrael = (now = new Date()): string => localFormat.format(now)

const toDate = (iso: string) => new Date(`${iso}T12:00:00Z`)

export function addDays(iso: string, days: number): string {
  const d = toDate(iso)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function hebrewDate(iso: string): { day: number; month: string } {
  const parts = hebrewFormat.formatToParts(toDate(iso))
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? ''
  return { day: Number(get('day')), month: get('month') }
}

// Fixed days without school. Longer breaks vary every year, so the teacher enters them as vacations.
const HOLIDAYS: Record<string, readonly [number, number][]> = {
  Tishri: [[1, 2], [9, 10], [14, 22]],
  Nisan: [[14, 21]],
  Sivan: [[5, 6]],
}

function isSchoolDay(iso: string, vacations: readonly DateRange[]): boolean {
  if (toDate(iso).getUTCDay() > 4) return false
  if (vacations.some(v => v.from <= iso && iso <= v.to)) return false
  const { day, month } = hebrewDate(iso)
  return !(HOLIDAYS[month] ?? []).some(([from, to]) => from <= day && day <= to)
}

/** First day of Rosh Chodesh: the 30th when the month has one, otherwise the 1st. */
function startsRoshChodesh(iso: string): boolean {
  const { day } = hebrewDate(iso)
  return day === 30 || (day === 1 && hebrewDate(addDays(iso, -1)).day !== 30)
}

const MAX_BREAK = 120

/** The reward day is the first school day on or after Rosh Chodesh; the reminder is one school day earlier. */
export function reminderFor(today: string, vacations: readonly DateRange[]): Reminder | null {
  if (!isSchoolDay(today, vacations)) return null

  let due = startsRoshChodesh(today)
  for (let i = 1, d = addDays(today, -1); !due && i < MAX_BREAK && !isSchoolDay(d, vacations); i++, d = addDays(d, -1)) {
    due = startsRoshChodesh(d)
  }
  if (due) return { kind: 'today', rewardDate: today }

  let found = false
  for (let i = 1, d = addDays(today, 1); i < MAX_BREAK; i++, d = addDays(d, 1)) {
    found ||= startsRoshChodesh(d)
    if (isSchoolDay(d, vacations)) return found ? { kind: 'tomorrow', rewardDate: d } : null
  }
  return null
}
