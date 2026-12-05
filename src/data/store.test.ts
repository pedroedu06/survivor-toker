import { describe, expect, test } from 'bun:test'
import { DAILY_SKIN_SLOTS, dailySkinOffers, FEATURED_SKIN, msUntilRefresh, storeDay } from './store'

// Brazil (UTC-3): getTimezoneOffset() = 180.
const BRT = 180
const at = (iso: string) => Date.parse(iso)

describe('daily store', () => {
  test('featured legendary + 3x2 grid: 2 epic, 2 uncommon, 2 common', () => {
    const count = (r: string) => DAILY_SKIN_SLOTS.filter((x) => x === r).length
    expect(FEATURED_SKIN).toBe('legendary')
    expect(DAILY_SKIN_SLOTS.length).toBe(6)
    expect([count('epic'), count('uncommon'), count('common')]).toEqual([2, 2, 2])
    expect(dailySkinOffers().map((o) => o.slot)).toEqual([-1, 0, 1, 2, 3, 4, 5])
  })

  test('the day changes at 21:00 local time', () => {
    const before = storeDay(at('2026-12-05T20:59:59-03:00'), BRT)
    const after = storeDay(at('2026-12-05T21:00:00-03:00'), BRT)
    expect(after).toBe(before + 1)
    expect(storeDay(at('2026-12-06T20:59:59-03:00'), BRT)).toBe(after)
  })

  test('countdown reaches the next 21:00', () => {
    expect(msUntilRefresh(at('2026-12-05T20:00:00-03:00'), BRT)).toBe(3_600_000)
    expect(msUntilRefresh(at('2026-12-05T21:00:00-03:00'), BRT)).toBe(24 * 3_600_000)
  })
})
