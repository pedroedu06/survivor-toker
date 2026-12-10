/** [provisional] How many zombies can be alive. Where they come from is in `maps.ts`. */
export type SpawnDef = {
  /**
   * Max zombies alive at once (performance budget in DESIGN.md). The rest of the round waits and
   * spawns as zombies die, like other survivors games.
   */
  maxAlive: number
}

export const spawn: SpawnDef = {
  maxAlive: 50,
}
