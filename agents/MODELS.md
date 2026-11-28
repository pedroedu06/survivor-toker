# MODELS.md — character, enemy and weapon model standard

Read this before creating or changing any 3D model. Decisions behind it live in `DESIGN.md` ("Visuals and camera").

## Files

| What | Where |
|---|---|
| Base template (editable) | `art/characters/trooper_base.blend` |
| Base template (game) | `art/characters/trooper_base.glb` (mesh + rig + all animations) |
| Previews | `art/previews/` (`trooper_anim_sheet.png` shows every animation) |

New characters/skins/enemies: open `trooper_base.blend`, **Save As** `art/characters/<id>.blend`, change only the mesh look (colors, clothes, accessories, face), keep the rig and actions, export `<id>.glb`.

## Base template ("Trooper")

Every character, skin and enemy (zombies included) is built from this mold. Do not change the proportions per character; vary colors, clothing, accessories and face only.

- **Scale:** 1 Blender unit = 1 m. Height ~1.0 m (helmet top ~1.02). Width ~0.66 (head is the widest part). Collision radius in game ~0.45.
- **Origin:** at the feet, center of the base (0, 0, 0).
- **Facing:** -Y in Blender (becomes +Z in Three.js after glTF export with +Y up).
- **Proportions:** big egg head (~0.6 wide, center z ≈ 0.68), small pear body (z ≈ 0.12–0.47), short tube arms and legs, round mitten hands, rounded boots with a dark sole.
- **Style:** smooth shading, flat saturated colors, one material per color (`<Character>_<Part>`), no textures. Details (pouches, buckles, patches) sit **on** the surface (raycast placement), never sunk into or poking through it. Clothing (vest, belt) is a shell built from the body shape so the body never shows through.
- **Face:** black oval eyes with a small white highlight, brows, thin arc mouth, all placed on the head surface. Soldier: slanted "angry" brows + smile. No muzzle/snout shape.
- **Triangles:** current Trooper ~16.6k (too high). Target ≤ 6k for playable characters, ≤ 2–3k for common zombies (many on screen). Decimate before shipping; keep the face readable.

## Rig (same for every character)

Armature object `<Character>Rig`, mesh parented with an Armature modifier. Weights are rigid per part (each loose part follows one bone), with a short blend at the elbow, knee/ankle and waist.

```
root                 (non-deform, at the feet; moves/rotates the whole body)
└─ hips
   ├─ spine          (torso, vest, backpack)
   │  ├─ head        (head, helmet, face)
   │  ├─ upper_arm.L ─ forearm.L ─ hand.L
   │  └─ upper_arm.R ─ forearm.R ─ hand.R
   │                               └─ weapon.R  (non-deform socket)
   ├─ thigh.L ─ foot.L
   └─ thigh.R ─ foot.R
```

`.L` = character's left = +X in Blender. Rotations are quaternions.

### Weapon socket

`weapon.R` is a child of `hand.R`. In game, attach the weapon model to this bone (Three.js: `skeleton.getBoneByName('weaponR')` — glTF/Three may strip the dot, check the loaded names). Weapons never get their own animations: switching weapons is swapping the attached model.

## Animations (same names for every character)

24 fps. Actions are named `<Character>_<anim>`; in game, match by the suffix.

| Anim | Frames | Loop | Description |
|---|---|---|---|
| `idle` | 0–32 | yes | Standing, breathing (chest rise, slight arm sway) |
| `run` | 0–16 | yes | Default run: lean forward, legs/arms swing, small bounce |
| `shoot` | 0–24 | yes | Aiming pose only (both arms forward, weapon hand on `weapon.R`), tiny sway. No recoil (do it in code if needed) |
| `hit` | 0–14 | no | Very small knock back (~7°) and recover |
| `death` | 0–40 | no | Falls flat on the back; last frame holds the lying pose |
| `melee` | 0–20 | no | Right arm sweeps an arc from the character's right to its left (viewer's left → right) with a torso twist |

Game usage (Three.js): `AnimationMixer`; `idle`/`run` cross-fade by speed; `shoot` should be layered on the upper body (arms/spine) over `run`; `hit` is a short additive/one-shot; `death` clamps on the last frame (`clampWhenFinished = true`, `LoopOnce`).

Known limitation: from the top-down game camera the arms are mostly hidden under the head, so `shoot` and `melee` read through the weapon in the hand, not the arms.

## Weapons

- Separate model per weapon: `art/weapons/<id>.blend` / `.glb`.
- **Slightly more realistic** than the characters, but still chunky and readable from the top camera.
- Origin at the grip (where the hand holds it), barrel/blade pointing forward (-Y in Blender). An empty named `muzzle` at the barrel tip (where shots/flash spawn).
- ~300–1500 tris. Rarity variants = color/material swaps of the same mesh.

### Weapon models (first set) [provisional until the user approves]

Files: `art/weapons/weapons.blend` (one collection per weapon; build scripts in the text blocks `gun_lib` / `gun_builds`), one `.glb` per weapon in `art/weapons/`, previews in `art/weapons/previews/` (`weapons_sheet.png`).

Style: more realistic than the characters (real proportions, beveled hard-surface parts, metal / polymer / wood materials), modeled at real size and scaled by **0.55** to game size (the characters are ~1 m tall).

| Weapon | File | Game length | Tris | Moving parts (children) |
|---|---|---|---|---|
| Assault rifle (M16-style, carry handle, quad rail) | `assault_rifle.glb` | ~0.61 m | ~5.6k | `assault_rifle_mag` |
| SMG (MP5-style, retractable stock) | `smg.glb` | ~0.41 m | ~2.8k | `smg_mag`, `smg_charging_handle` |
| Pump shotgun (870-style, wood) | `shotgun.glb` | ~0.67 m | ~2.6k | `shotgun_pump` (slides along -Y/+Y) |
| Bolt-action sniper (tactical stock, scope) | `sniper.glb` | ~0.78 m | ~3.4k | `sniper_bolt` (rotates up + slides back), `sniper_mag` |

Every weapon: origin at the **grip** (where the right hand holds), barrel along **-Y** in Blender, empties `<id>_muzzle` (shot origin) and `<id>_grip_l` (left-hand support point for animations); the shotgun also has `shotgun_loading_port` (where shells go in). Each moving part has its own origin at its pivot, so fire/reload animations (code or Blender) only move that child.

**Fire animations** (24 fps, action/clip `<id>_fire`, played once per shot; it moves the weapon root around the grip, so it adds on top of whatever the character is doing):

| Weapon | Clip | Frames | Motion |
|---|---|---|---|
| Assault rifle | `assault_rifle_fire` | 0–6 (0.25 s) | kicks back ~3 cm + 3° muzzle climb, returns |
| SMG | `smg_fire` | 0–4 (0.17 s) | small kick back + 2°, fast (full auto) |
| Sniper | `sniper_fire` | 0–14 (0.58 s) | strong kick back + 6°, slower return |
| Shotgun | `shotgun_fire` | 0–14 (0.58 s) | small kick back, then the muzzle rises ~11°, gentle return |

For a fire rate faster than the clip, restart it each shot or raise `timeScale`. Muzzle flash, shell ejection and projectile are code. **Pumping the shotgun, working the sniper bolt and reloads are not weapon-only animations:** they are made together with the character (the left hand moves the pump/bolt/mag), with the weapon's moving child keyed in sync with the character action.

## Exporting (glTF)

Select the rig and the mesh, then `File → Export → glTF 2.0 (.glb)`:
- Include: Selected Objects. +Y Up.
- Animation: mode **Actions**, Always Sample Animations on. Export deforming bones only = off (keeps `root` and `weapon.R`).
- Check the export lists all 6 animations.

## Rules for other agents

- Never change the proportions, bone names, or animation names of the template without asking the user; they are shared by every character.
- New animations are added to the template first, then copied to each character.
- Placeholders stay in game until the user asks to integrate a model.

## Turrets

| What | Where |
|---|---|
| Editable | `art/maps/start_base.blend`, scene **`turret_cannon`** |
| Game | `art/turrets/turret_cannon.glb` (turret + `fire` animation + projectile only) |
| Preview | `art/turrets/previews/turret_cannon_fire_sheet.png` |

First turret: **cannon** (shoots yellow cannonballs). Machine gun and others come later with the same hierarchy and animation idea.

```
turret_cannon_base            (static, origin at the bottom; sits on turret_slot_<side>)
└─ turret_cannon_head         (yaw pivot at local Z 0.62: code rotates Z to aim)
   └─ turret_cannon_barrel    (recoils along local +Y; barrel points -Y)
      ├─ turret_cannon_charge (yellow ball that grows in the mouth while charging)
      └─ turret_cannon_muzzle (empty: projectile spawn point)
projectile_cannonball         (separate prefab, r 0.13, yellow; code moves it)
```

**`fire` animation** (24 fps, 0–24 = 1 s, loop): "spits" the ball.
- 0–15 **charge**: head and barrel swell, the yellow ball grows in the mouth.
- **16 = shot**: ball in the mouth disappears, barrel recoils back, head squashes. Code spawns `projectile_cannonball` at `turret_cannon_muzzle` on this frame (t = 0.667 s of the clip).
- 16–24 recover to rest.

Fire rate: scale the clip with `timeScale` (e.g. 2 = two shots/s) and keep spawning the projectile at 0.667 × clip time. Aiming (head yaw), projectile flight, hit and muzzle flash are code. In the glTF the `fire` animation comes as **3 clips** (`turret_cannon_head`, `turret_cannon_barrel`, `turret_cannon_charge`), all 0–1 s: play the three together, in loop, with the same `timeScale`.

## Zombies

Same template and rig as the Trooper (bone names identical), rig object `ZombieRig`.

| Model | Files | Tris |
|---|---|---|
| Walker (torn shirt, pants, bare feet) | `art/characters/zombie_walker.blend` / `.glb` | ~20k |
| Knight (walker + `ZombieKnightArmor`: open-face helmet with red crest, breastplate, pauldrons, vambraces, greaves, tabard) | `art/characters/zombie_knight.blend` / `.glb` | ~28k |

Previews: `art/previews/zombie/` (`zombies_check.png` front/side/back, `zombie_anim_sheet.png`). The `.blend` files keep the build script in the text block `zombie_lib` (clothes are shells over the body with real irregular torn holes showing the skin, never round decals; face details are placed on the head surface).

**Too heavy for hordes:** decimate to ≤ 3k (walker) / ≤ 4k (knight) before shipping, or use a lower-poly LOD for far zombies.

Zombie animations (24 fps, actions `Zombie_<anim>`; in game match by suffix):

| Anim | Frames | Loop | Description |
|---|---|---|---|
| `idle_a` | 0–48 | yes | Shoulders back, looking up, right arm reaching forward |
| `idle_b` | 0–48 | yes | Shoulders forward, hunched, looking down, arms dangling |
| `walk` | 0–32 | yes | Slow, shoulders thrown back, swaying |
| `run` | 0–20 | yes | Limping: left leg strides, right leg stiff and dragged, arms reaching |
| `attack` | 0–22 | no | Pulls the right arm up toward itself and slams it down; **impact at frame 12** (0.5 s) |
| `hit` | 0–14 | no | Small knock back (same as the soldier) |
| `death` | 0–40 | no | Falls flat on the back (same as the soldier); hold last frame |

Pick `idle_a` / `idle_b` at random per zombie so the horde does not move in sync (also randomize the start time).
