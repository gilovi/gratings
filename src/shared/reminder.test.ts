import { describe, expect, it } from 'vitest'
import { hebrewDate, reminderFor } from './reminder'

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
