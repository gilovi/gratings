import { describe, expect, it } from 'vitest'
import { apply, emptyState, parseCommand } from './board'
import { DEFAULT_CAMPAIGN, OFFICIAL_VACATIONS, withSchedule } from './schedule'
import type { Settings } from './types'

const old = (vacations: Settings['vacations']) => withSchedule({ step: 7, vacations } as unknown as Settings)
const env = { newId: () => 'id', newCode: () => 'code', now: () => '2026-12-24T10:00:00Z' }

describe('withSchedule', () => {
  it('adds the official vacations and an endless campaign to settings saved before them', () => {
    expect(old([])).toMatchObject({ step: 7, vacations: OFFICIAL_VACATIONS, campaign: DEFAULT_CAMPAIGN })
  })
  it('keeps what the teacher entered, without repeating a vacation it already covers', () => {
    const own = { from: '2027-04-10', to: '2027-04-29' }
    const { vacations } = old([own])
    expect(vacations).toContainEqual(own)
    expect(vacations.some(v => v.name === 'פסח')).toBe(false)
    expect(vacations).toHaveLength(OFFICIAL_VACATIONS.length)
  })
  it('does not bring back a vacation the teacher removed', () => {
    const removed = apply(emptyState(), { type: 'setVacations', vacations: [] }, env)
    expect(withSchedule(removed.settings).vacations).toEqual([])
  })
  it('lists valid ranges in order', () => {
    expect(parseCommand({ type: 'setVacations', vacations: OFFICIAL_VACATIONS })).toEqual({ type: 'setVacations', vacations: OFFICIAL_VACATIONS })
  })
})

describe('setCampaign', () => {
  const parse = (campaign: unknown) => parseCommand({ type: 'setCampaign', campaign })
  it('is saved for all classes', () => {
    const campaign = { from: '2027-01-03', to: '2027-06-20', periods: { kind: 'weeks', weeks: 3 } } as const
    expect(apply(emptyState(), parse(campaign), env).settings.campaign).toEqual(campaign)
    expect(parse(DEFAULT_CAMPAIGN)).toMatchObject({ campaign: DEFAULT_CAMPAIGN })
  })
  it('refuses bad input', () => {
    const periods = { kind: 'hebrewMonth' }
    for (const bad of [null, { from: 'x', to: null, periods }, { from: '2027-02-01', to: '2027-01-01', periods }, { from: null, to: null, periods: { kind: 'x' } },
      { from: '2027-01-01', to: null, periods: { kind: 'weeks', weeks: 0 } }, { from: null, to: null, periods: { kind: 'weeks', weeks: 2 } }]) {
      expect(() => parse(bad)).toThrow()
    }
  })
})
