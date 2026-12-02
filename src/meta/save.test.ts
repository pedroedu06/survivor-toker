import { describe, expect, test } from 'bun:test'
import {
  createDefaultSave,
  DEFAULT_PLAYER_NAME,
  MAX_PLAYER_NAME_LENGTH,
  migrateSave,
  SAVE_VERSION,
  sanitizePlayerName,
  sanitizeWalletCoins,
} from './save'
import { loadSave, persistSave } from './storage'

describe('meta save schema and migrations', () => {
  test('creates default save with version, Jogador and 0 walletCoins', () => {
    expect(createDefaultSave()).toEqual({
      version: SAVE_VERSION,
      playerName: DEFAULT_PLAYER_NAME,
      walletCoins: 0,
    })
  })

  test('sanitizes and caps playerName to MAX_PLAYER_NAME_LENGTH', () => {
    expect(sanitizePlayerName('  Pedro  ')).toBe('Pedro')
    expect(sanitizePlayerName('   ')).toBe(DEFAULT_PLAYER_NAME)
    expect(sanitizePlayerName('')).toBe(DEFAULT_PLAYER_NAME)
    expect(sanitizePlayerName(null)).toBe(DEFAULT_PLAYER_NAME)
    expect(sanitizePlayerName('12345678901234567890')).toBe('1234567890123456')
    expect(sanitizePlayerName('12345678901234567890').length).toBe(MAX_PLAYER_NAME_LENGTH)
    expect(sanitizePlayerName('Line1\nLine2')).toBe('Line1 Line2')
  })

  test('clamps walletCoins to non-negative integers', () => {
    expect(sanitizeWalletCoins(0)).toBe(0)
    expect(sanitizeWalletCoins(125.9)).toBe(125)
    expect(sanitizeWalletCoins(-10)).toBe(0)
    expect(sanitizeWalletCoins(Number.NaN)).toBe(0)
    expect(sanitizeWalletCoins('50')).toBe(0)
  })

  test('migrates unversioned, v0 and corrupt payloads cleanly', () => {
    expect(migrateSave(null)).toEqual(createDefaultSave())
    expect(migrateSave('corrupt')).toEqual(createDefaultSave())
    expect(migrateSave([])).toEqual(createDefaultSave())
    expect(migrateSave({ playerName: 'Soldado', walletCoins: 42 })).toEqual({
      version: SAVE_VERSION,
      playerName: 'Soldado',
      walletCoins: 42,
    })
    expect(migrateSave({ version: 0, playerName: '  A  ', walletCoins: -5 })).toEqual({
      version: SAVE_VERSION,
      playerName: 'A',
      walletCoins: 0,
    })
  })

  test('storage falls back gracefully when indexedDB is unavailable (test env)', async () => {
    const initial = await loadSave()
    expect(initial.version).toBe(SAVE_VERSION)
    await persistSave({ version: SAVE_VERSION, playerName: 'Toker', walletCoins: 15 })
    const reloaded = await loadSave()
    expect(reloaded).toEqual({ version: SAVE_VERSION, playerName: 'Toker', walletCoins: 15 })
  })
})
