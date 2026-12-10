/** [provisional] Arena limits and entity budgets. */
export type ArenaDef = {
  /** Half the side of the square arena, centered at the origin, in world units. */
  halfSize: number
  /** Projectile pool capacity. Shots are skipped when it is full. */
  maxProjectiles: number
  /** Enemy pool capacity. Spawns are skipped when it is full. */
  maxEnemies: number
}

export const arena: ArenaDef = {
  halfSize: 30,
  maxProjectiles: 256,
  // maxAlive (50) + room for bosses and DEV-spawned extras; also sizes the zombie render pools.
  maxEnemies: 64,
}
