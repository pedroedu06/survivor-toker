import { describe, expect, test } from 'bun:test'
import type { RoundPhase } from '../core/world'
import { isNight } from './dayNight'

const at = (number: number, phase: RoundPhase = 'active') => isNight({ number, phase })

describe('day and night cycle', () => {
  test('rounds 1-10 are day; the intermission after round 10 is already night', () => {
    expect(at(0)).toBe(false)
    for (let r = 1; r <= 10; r++) expect(at(r)).toBe(false)
    for (let r = 1; r <= 9; r++) expect(at(r, 'intermission')).toBe(false)
    expect(at(10, 'intermission')).toBe(true)
  })

  test('rounds 11-20 are night; dawn after round 20; 21 is day', () => {
    for (let r = 11; r <= 20; r++) expect(at(r)).toBe(true)
    expect(at(19, 'intermission')).toBe(true)
    expect(at(20, 'intermission')).toBe(false)
    expect(at(21)).toBe(false)
    expect(at(31)).toBe(true)
  })

  test('a failed run keeps the look of its round', () => {
    expect(at(15, 'failed')).toBe(true)
    expect(at(5, 'failed')).toBe(false)
  })
})
