import { expect, test } from 'bun:test'
import { isChristmas } from './christmas'
import { MAP_PINES } from './pines.gen'

test('the decorations are up from December 10 to 27, every year', () => {
  for (const year of [2026, 2027]) {
    const on = (m: number, d: number) => isChristmas(new Date(year, m - 1, d, 23, 59))
    expect([on(12, 9), on(12, 10), on(12, 25), on(12, 27)]).toEqual([false, true, true, true])
    expect([on(12, 28), on(1, 15), on(11, 25)]).toEqual([false, false, false])
  }
})

test('every pine is a stack of cones, each one higher and narrower', () => {
  expect(MAP_PINES.length).toBe(29)
  for (const pine of MAP_PINES) {
    expect(pine.length).toBe(3)
    for (let i = 1; i < pine.length; i++) {
      expect(pine[i]?.[2]).toBeGreaterThan(pine[i - 1]?.[2] ?? 0)
      expect(pine[i]?.[4]).toBeLessThan(pine[i - 1]?.[4] ?? 0)
    }
  }
})
