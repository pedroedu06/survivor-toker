import { describe, expect, it } from 'bun:test'
import { CHARACTER_PORTRAIT, CHARACTERS, DEFAULT_CHARACTER } from './characters'

describe('characters data', () => {
  it('has unique ids', () => {
    const ids = CHARACTERS.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('includes DEFAULT_CHARACTER and marks it available', () => {
    const def = CHARACTERS.find((c) => c.id === DEFAULT_CHARACTER)
    expect(def).toBeDefined()
    expect(def?.available).toBe(true)
  })

  it('marks every locked entry as unavailable', () => {
    const locked = CHARACTERS.filter((c) => c.id !== DEFAULT_CHARACTER)
    expect(locked.length).toBe(5)
    for (const entry of locked) {
      expect(entry.available).toBe(false)
    }
  })

  it('defines valid portrait framing', () => {
    expect(CHARACTER_PORTRAIT.size).toBeGreaterThan(0)
    expect(CHARACTER_PORTRAIT.headHeight).toBeGreaterThan(0)
    expect(CHARACTER_PORTRAIT.fill).toBeGreaterThan(0)
  })
})
