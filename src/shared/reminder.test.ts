import { describe, expect, it } from 'vitest'
import { hebrewDate, nextReward, reminderFor } from './reminder'
import { OFFICIAL_VACATIONS } from './schedule'
import type { Campaign } from './types'

// Anchors: 1 Tishrei 5787 = Sat 2026-09-12; 1 Shevat 5787 = Sat 2027-01-09; 1 Adar I 5787 = Mon 2027-02-08.
describe('hebrewDate', () => {
  it('matches known dates', () => {
    expect(hebrewDate('2026-09-12')).toMatchObject({ day: 1, month: 'Tishri' })
    expect(hebrewDate('2027-01-09')).toMatchObject({ day: 1, month: 'Shevat' })
    expect(hebrewDate('2027-02-08')).toMatchObject({ day: 1 })
  })
})

describe('reminderFor', () => {
  it('reminds on Thursday when Rosh Chodesh is Shabbat, and rewards on Sunday', () => {
    expect(reminderFor('2027-01-06', [])).toBeNull()
    expect(reminderFor('2027-01-07', [])).toEqual({ kind: 'tomorrow', rewardDate: '2027-01-10' })
    expect(reminderFor('2027-01-08', [])).toBeNull()
    expect(reminderFor('2027-01-10', [])).toEqual({ kind: 'today', rewardDate: '2027-01-10' })
    expect(reminderFor('2027-01-11', [])).toBeNull()
  })
  it('uses the first day of a two-day Rosh Chodesh, once', () => {
    // 30 Shevat = Sun 2027-02-07, 1 Adar I = Mon 2027-02-08
    expect(reminderFor('2027-02-04', [])).toEqual({ kind: 'tomorrow', rewardDate: '2027-02-07' })
    expect(reminderFor('2027-02-07', [])).toEqual({ kind: 'today', rewardDate: '2027-02-07' })
    expect(reminderFor('2027-02-08', [])).toBeNull()
  })
  it('moves both days around a vacation', () => {
    const vacation = [{ from: '2027-01-07', to: '2027-01-11' }]
    expect(reminderFor('2027-01-06', vacation)).toEqual({ kind: 'tomorrow', rewardDate: '2027-01-12' })
    expect(reminderFor('2027-01-07', vacation)).toBeNull()
    expect(reminderFor('2027-01-12', vacation)).toEqual({ kind: 'today', rewardDate: '2027-01-12' })
  })
  it('skips Rosh Hashana without being told', () => {
    // Rosh Hashana is Sat-Sun 12-13 Sep 2026
    expect(reminderFor('2026-09-10', [])).toEqual({ kind: 'tomorrow', rewardDate: '2026-09-14' })
  })
})

describe('campaign', () => {
  const campaign = (change: Partial<Campaign>): Campaign => ({ from: null, to: null, periods: { kind: 'hebrewMonth' }, ...change })
  it('ends periods every few weeks from the start, but not on the start itself', () => {
    const c = campaign({ from: '2026-12-27', periods: { kind: 'weeks', weeks: 2 } })
    expect(reminderFor('2026-12-27', [], c)).toBeNull()
    expect(reminderFor('2027-01-03', [], c)).toBeNull()
    expect(reminderFor('2027-01-07', [], c)).toEqual({ kind: 'tomorrow', rewardDate: '2027-01-10' })
    expect(reminderFor('2027-01-10', [], c)).toEqual({ kind: 'today', rewardDate: '2027-01-10' })
    expect(reminderFor('2027-01-24', [], c)).toEqual({ kind: 'today', rewardDate: '2027-01-24' })
  })
  it('ends periods on the first of a calendar month', () => {
    const c = campaign({ periods: { kind: 'month' } })
    expect(reminderFor('2027-01-31', [], c)).toEqual({ kind: 'tomorrow', rewardDate: '2027-02-01' })
    expect(reminderFor('2027-02-07', [], c)).toBeNull()
  })
  it('can have no periods', () => {
    expect(reminderFor('2027-01-10', [], campaign({ periods: { kind: 'none' } }))).toBeNull()
  })
  it('is silent before it starts and after it ends', () => {
    expect(reminderFor('2027-01-10', [], campaign({ from: '2027-01-20' }))).toBeNull()
    expect(reminderFor('2027-02-07', [], campaign({ to: '2027-01-20' }))).toBeNull()
  })
  it('finishes on the last school day before the end, not after the summer', () => {
    const c = campaign({ to: '2027-06-25', periods: { kind: 'none' } })
    expect(reminderFor('2027-06-17', OFFICIAL_VACATIONS, c)).toEqual({ kind: 'tomorrow', rewardDate: '2027-06-20', final: true })
    expect(reminderFor('2027-06-20', OFFICIAL_VACATIONS, c)).toEqual({ kind: 'today', rewardDate: '2027-06-20', final: true })
    expect(reminderFor('2027-09-01', OFFICIAL_VACATIONS, c)).toBeNull()
  })
  it('joins a period that ends with the campaign into the final day', () => {
    expect(reminderFor('2027-01-10', [], campaign({ to: '2027-01-10' }))).toEqual({ kind: 'today', rewardDate: '2027-01-10', final: true })
  })
  it('tells the next reward day', () => {
    expect(nextReward('2026-12-24', OFFICIAL_VACATIONS, campaign({}))).toEqual({ date: '2027-01-10', final: false })
    expect(nextReward('2026-12-24', [], campaign({ to: '2026-12-31' }))).toEqual({ date: '2026-12-31', final: true })
    expect(nextReward('2026-12-24', [], campaign({ periods: { kind: 'none' } }))).toBeNull()
  })
})
