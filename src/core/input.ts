/**
 * What the simulation receives each fixed step. Kept tiny and serializable:
 * it is the base of the future input log (seed + inputs => replay).
 */
export type InputState = {
  /** Desired movement on x, in [-1, 1]. Screen right = +x. */
  moveX: number
  /** Desired movement on z, in [-1, 1]. Screen up = -z. */
  moveZ: number
  /**
   * Aim direction on the ground plane (any length). (0, 0) = no aim input this step:
   * the player keeps the last aim.
   */
  aimX: number
  aimZ: number
  /**
   * Trigger held this step (manual fire: aim stick dragged, mouse button or space).
   * Ignored while auto-fire is on (the gun fires by itself).
   */
  fire: boolean
  /** One-step command: switch auto-fire on/off (AUTO button, V on PC). */
  toggleAutoFire: boolean
  /** One-step command: skip the current intermission. */
  skipIntermission: boolean
  /** One-step command: buy this shop item id ('' = nothing). */
  buyItem: string
  /** One-step command: use this inventory item id ('' = nothing). */
  useItem: string
  /** One-step command: reload the weapon (R on PC, a button on mobile). */
  reload: boolean
  /** One-step command: switch to this loadout slot (weapon bar, keys 1-3). -1 = nothing. */
  switchWeapon: number
  /** One-step command: buy the next level of this weapon upgrade id ('' = nothing). */
  upgradeWeapon: string
  /**
   * One-step base command (intermission only): `upgrade:<side>`, `repair:<side>` or
   * `turret:<side>`, side = n/e/s/w (see systems/base.ts). '' = nothing.
   */
  base: string
  /** One-step command: open the Mystery Box (intermission, near it, with a key). */
  openBox: boolean
  /** One-step command: a weapon's special button. No weapon has one now (the pirate's fury became
   * Jack's ult); it stays because it has its own column in the input log. */
  special: boolean
  /** One-step command: the character's ult (button shown once it is charged). */
  ult: boolean
  /**
   * One-step command: throw the aimed ult this far (m) along the aim (Bombernite; `ult` starts
   * aiming). -1 = nothing.
   */
  ultThrow: number
  /** One-step command: stop aiming the ult without using it. */
  ultCancel: boolean
  /** One-step dev command(s), ';'-separated (see systems/dev.ts). '' = nothing. */
  dev: string
}

export function createInputState(): InputState {
  return {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: 0,
    fire: false,
    toggleAutoFire: false,
    skipIntermission: false,
    buyItem: '',
    useItem: '',
    upgradeWeapon: '',
    reload: false,
    switchWeapon: -1,
    base: '',
    openBox: false,
    special: false,
    ult: false,
    ultThrow: -1,
    ultCancel: false,
    dev: '',
  }
}
