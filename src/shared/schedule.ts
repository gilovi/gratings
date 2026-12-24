import type { Campaign, DateRange, Settings } from './types'

export const DEFAULT_CAMPAIGN: Campaign = { from: null, to: null, periods: { kind: 'hebrewMonth' } }
export const MAX_WEEKS = 26

/**
 * Ministry of Education circular 0363 for 5787: Jewish state schools up to grade 9.
 * https://apps.education.gov.il/mankal/Hodaa.aspx?siduri=362
 * Every year: replace the list and the year, and each board gets the new dates once.
 */
export const CALENDAR_YEAR = 5787
export const OFFICIAL_VACATIONS: DateRange[] = [
  { name: 'ראש השנה', from: '2026-09-11', to: '2026-09-13' },
  { name: 'יום כיפור וסוכות', from: '2026-09-20', to: '2026-10-03' },
  { name: 'חנוכה', from: '2026-12-06', to: '2026-12-12' },
  { name: 'פורים', from: '2027-03-23', to: '2027-03-24' },
  { name: 'פסח', from: '2027-04-13', to: '2027-04-28' },
  { name: 'יום העצמאות', from: '2027-05-12', to: '2027-05-12' },
  { name: 'שבועות', from: '2027-06-10', to: '2027-06-11' },
  { name: 'חופשת הקיץ', from: '2027-06-21', to: '2027-08-31' },
]

export const byDate = (a: DateRange, b: DateRange) => a.from.localeCompare(b.from)

/** Fills in what settings saved by an earlier version lack. Vacations are added once a year, so a removed one stays removed. */
export function withSchedule(settings: Omit<Settings, 'campaign' | 'calendarYear'> & Partial<Settings>): Settings {
  const full = { ...settings, campaign: settings.campaign ?? DEFAULT_CAMPAIGN, calendarYear: CALENDAR_YEAR }
  if ((settings.calendarYear ?? 0) >= CALENDAR_YEAR) return full
  const missing = OFFICIAL_VACATIONS.filter(o => !settings.vacations.some(v => v.from <= o.from && o.to <= v.to))
  return { ...full, vacations: [...settings.vacations, ...missing].sort(byDate) }
}
