import { DEFAULT_CAMPAIGN } from './schedule'
import type { Campaign, DateRange } from './types'

/** Final: the campaign ends, not just a period of it. */
export interface Reminder { kind: 'tomorrow' | 'today'; rewardDate: string; final?: true }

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

const daysBetween = (from: string, to: string) => Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000)

/** Whether a period ended just before this day. */
function startsPeriod(iso: string, { from, to, periods }: Campaign): boolean {
  if ((from && iso <= from) || (to && iso > to)) return false
  switch (periods.kind) {
    case 'hebrewMonth': return startsRoshChodesh(iso)
    case 'month': return iso.endsWith('-01')
    case 'weeks': return !!from && daysBetween(from, iso) % (periods.weeks * 7) === 0
    case 'none': return false
  }
}

/** The last school day of the campaign, for one that ends. */
function finalDay(vacations: readonly DateRange[], { from, to }: Campaign): string | null {
  if (!to) return null
  for (let i = 0, d = to; i < MAX_BREAK && (!from || d >= from); i++, d = addDays(d, -1)) {
    if (isSchoolDay(d, vacations)) return d
  }
  return null
}

/** Rewards are given on the first school day of a new period, and on the last school day of the campaign. */
function rewardOn(day: string, vacations: readonly DateRange[], campaign: Campaign, final: string | null): 'period' | 'final' | null {
  if (day === final) return 'final'
  if (campaign.to && day > (final ?? campaign.to)) return null
  let due = startsPeriod(day, campaign)
  for (let i = 1, d = addDays(day, -1); !due && i < MAX_BREAK && !isSchoolDay(d, vacations); i++, d = addDays(d, -1)) {
    due = startsPeriod(d, campaign)
  }
  return due ? 'period' : null
}

/** Shown on the reward day and on the school day before it. */
export function reminderFor(today: string, vacations: readonly DateRange[], campaign: Campaign = DEFAULT_CAMPAIGN): Reminder | null {
  if (!isSchoolDay(today, vacations)) return null
  const final = finalDay(vacations, campaign)
  const check = (kind: Reminder['kind'], day: string): Reminder | null => {
    const reward = rewardOn(day, vacations, campaign, final)
    return reward && { kind, rewardDate: day, ...(reward === 'final' && { final: true }) }
  }
  const now = check('today', today)
  if (now) return now
  for (let i = 1, d = addDays(today, 1); i < MAX_BREAK; i++, d = addDays(d, 1)) {
    if (isSchoolDay(d, vacations)) return check('tomorrow', d)
  }
  return null
}

/** The nearest reward day from today on, up to about a year ahead. */
export function nextReward(today: string, vacations: readonly DateRange[], campaign: Campaign): { date: string; final: boolean } | null {
  const final = finalDay(vacations, campaign)
  for (let i = 0, d = today; i < 400; i++, d = addDays(d, 1)) {
    const reward = isSchoolDay(d, vacations) && rewardOn(d, vacations, campaign, final)
    if (reward) return { date: d, final: reward === 'final' }
  }
  return null
}
