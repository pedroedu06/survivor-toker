import { describe, expect, test } from 'bun:test'
import { activePointCount, decodeHideGrid, maps, snowBase, startBase, testArena } from './maps'
import { getMenuMap } from './modes'

describe('testArena', () => {
  test('has the 4 cardinal spawn points', () => {
    expect(testArena.spawnPoints.map((p) => p.id)).toEqual(['north', 'south', 'east', 'west'])
  })

  test('spawn points are inside the map, away from the walls', () => {
    for (const p of testArena.spawnPoints) {
      const d = Math.hypot(p.x, p.z)
      expect(d + testArena.spawnSpread).toBeLessThan(testArena.halfSize)
      expect(d).toBeLessThanOrEqual(testArena.halfSize * 0.9)
    }
  })

  test('active point count never goes outside 1..points', () => {
    expect(activePointCount(testArena, 0)).toBe(1)
    expect(activePointCount(testArena, 1000)).toBe(4)
  })
})

describe('snowBase (Gelo)', () => {
  test('same layout as the Forest: spawns, base slots, turret slots, box', () => {
    expect(snowBase.spawnPoints).toEqual(startBase.spawnPoints)
    expect(snowBase.slots).toEqual(startBase.slots)
    expect(snowBase.turretSlots).toEqual(startBase.turretSlots)
    expect(snowBase.box).toEqual(startBase.box)
    expect(snowBase.theme).toBe('snow')
  })

  test('the snow mounds hide the player like the Forest bushes', () => {
    const cells = (m: typeof snowBase) =>
      m.hideGrid ? decodeHideGrid(m.hideGrid).reduce((a, b) => a + b, 0) : 0
    expect(cells(snowBase)).toBeGreaterThan(cells(startBase) * 0.7)
  })

  test('igloo (north-east grove) and snowman (south-east) block the way', () => {
    const hit = (x: number, z: number) =>
      (snowBase.obstacles ?? []).some((o) => Math.abs(o.x - x) <= o.hx && Math.abs(o.z - z) <= o.hz)
    expect(hit(25.5, -16.6)).toBe(true)
    expect(hit(16.5, 16.3)).toBe(true)
  })

  test('the mode screen map "Gelo" plays it', () => {
    expect(maps[getMenuMap('snow').mapId ?? '']).toBe(snowBase)
    expect(maps[getMenuMap('forest').mapId ?? '']).toBe(startBase)
  })
})
