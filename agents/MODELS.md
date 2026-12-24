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
- **Detail discipline (mandatory for HD upgrades):** NEVER add floating, disconnected, or arbitrary filler parts just to spend polygons. Before adding any accessory, strap, flap, lump, or prop, verify two things: (1) is it physically grounded/attached cleanly to the character (zero floating bits — build pockets, flaps, and cloth bibs on the curved pear torso as surface-conforming curved shells solidified inward, never flat rigid boxes whose corners lift off)? and (2) is it genuinely useful and readable for the character's silhouette and story? If not, leave it out.
- **Face:** black oval eyes with a small white highlight, brows, thin arc mouth, all placed on the head surface. Soldier: slanted "angry" brows + smile. No muzzle/snout shape.
- **Triangles:** upgraded HD Trooper **~32.8k tris** (32,774 tris, 22 flat materials merged into 1 draw call by `prepareCharacter()`, generator embedded in `trooper_hd_upgrade.py`, previews in `art/previews/gemini/trooper_hd/`). Since only 1 player Trooper is on screen, the higher detail budget stays lightweight while keeping common zombies decimated (≤ 2–3k) for hordes.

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

`weapon.R` is a child of `hand.R`. In Blender, a weapon sits on this bone with an **identity transform**: grip in the right hand, barrel forward.

In Three.js the bone is named `weaponR` (the dot is stripped). It keeps Blender's axes (+Z up, -Y forward), but each weapon `.glb` was exported +Y up. So the game attaches the weapon scene to `weaponR` with `rotation.x = +90°` (`render/weapons.ts`).

Switching weapons is swapping the attached model. Each weapon's moving parts have their own clips (see Weapons).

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
| `blink` | 0–8 | no | Eyes closed on frames 2–6 (face bones) |

**Weapon animations (trooper)**

These are upper body only and synced frame by frame with the weapon clips.

- First set (`<w>` = `pistol`, `assault_rifle`, `smg`, `shotgun`, `sniper`):

| Anim | Frames | Loop | Weapon clip played with it |
|---|---|---|---|
| `hold_<w>` | 0–24 | yes | none (aim pose, both hands on the weapon) |
| `fire_<w>` | pistol 0–8, rifle 0–6, smg 0–4, shotgun/sniper 0–14 | no | `<w>_fire` (recoil reaction; pistol also `pistol_fire_slide`) |
| `pump_shotgun` | 0–12 | no | `shotgun_pump_action` |
| `bolt_sniper` | 0–16 | no | `sniper_bolt_cycle` |
| `reload_<w>` | pistol 0–36, rifle 0–44, smg 0–42, shotgun 0–64 (5 shells one by one, then a pump), sniper 0–52 | no | `<w>_reload` |

- Second set (`<w>` = `m1911`, `revolver`, `springfield`, `shotgun_short`, `shotgun_tactical`, `uzi`, `scar`, `ak47`; 27 dedicated clips in `trooper_base.blend` / `.glb`, script embedded in text block `weapons_set2_anims.py`, previews in `art/previews/gemini/gemini_weapons_2_{hold,recoil,reload,cycle}_sheet.png`):

| Anim | Frames | Loop | Weapon clip played with it |
|---|---|---|---|
| `hold_<w>` | 0–24 | yes | none (tailored two-handed aim pose for each weapon's grip/handguard/pump) |
| `fire_<w>` | m1911/revolver 0–8, scar/ak47 0–6, uzi 0–4, springfield/shotgun_short/shotgun_tactical 0–14 | no | `<w>_fire` (+ companion slide/hammer/cylinder/bolt clips) |
| `pump_shotgun_short` / `pump_shotgun_tactical` | 0–12 | no | `<w>_pump_action` (0.06 m short / 0.08 m tactical travel) |
| `bolt_springfield` | 0–16 | no | `springfield_bolt_cycle` (right hand lifts, pulls back, pushes and locks bolt) |
| `reload_<w>` | m1911/revolver 0–36, uzi 0–42, scar/ak47 0–44, springfield 0–64 (2.67 s), shotgun_short 0–64 (5 shells + pump), shotgun_tactical 0–88 (8 shells + pump) | no | `<w>_reload` (m1911: mag swap + slide rack; revolver: crane swing-out, load/spin, slap shut; springfield: right hand opens bolt, thumbs 5-round stripper clip down, closes bolt; shotguns: 5 shells on short / 8 shells on tactical into loading port + pump rack; uzi: grip mag swap + top knob rack; scar: mag swap; ak47: rock curved mag + right-hand bolt rack) |

**Melee weapon animations (trooper)**

`<m>` is `knife`, `katana` or `axe`. The model sits in the hand on `weapon.R`, like the guns.

| Anim | Frames | Loop | Impact (in game) |
|---|---|---|---|
| `hold_<m>` | 0–24 | yes | none (guard pose, blade forward and to the right) |
| `fire_<m>` | knife 0–12, katana 0–18, axe 0–24 | no | knife **0.114 s**, katana **0.197 s**, axe **0.295 s** |

- Each swing winds up toward the character's left, then strikes back across the front toward its right.
- The impact is the moment the blade tip (`<m>_tip`; `axe_head` on the axe) crosses dead-center in front during the strike, not during the wind-up. It is measured from the clip, and the values live in `MELEE_IMPACT` in `render/characters.ts`. Re-measure them when a clip changes.
- The game scales the clip so the impact lands on the weapon's `hitDelay`, when the sim applies the hit. The `hitDelay`s are close to these times, so the clips play at about 1×.
- The slash crescent is drawn in code (`render/meleeTrail.ts`).
- The generic `melee` clip (empty hand, impact ~0.19 s) is only a fallback for a melee weapon with no `hold_`/`fire_` clips.

**Face bones**

The face is swapped by scaling bones to 0 or 1: `head_eyes_open`, `head_eyes_blink`, `head_mouth_alive`, `head_face_dead`. The zombies have `head_face_alive` and `head_face_dead`. `death` swaps to the dead face at frame 2.

Known issue: the trooper's `blink` clip also keys `head_face_dead` at scale 1. The game does not use that clip: it drives the trooper's eyes in code.

**Game usage (player, `render/characters.ts`)**
- Lower body: `idle` and `run`, cross-faded by speed.
- Upper body: one action at a time, with a short cross-fade between them:
  - `hold_<w>` at rest;
  - on each shot: `fire_<w>`, then `pump_shotgun` or `bolt_sniper` for those weapons;
  - during a reload: `reload_<w>`.
- Timing:
  - fire and cycle are sped up to fit the fire interval: `timeScale = (fire + cycle length) × shots/s`, minimum 1;
  - reload: `timeScale = clip length / reload time`.
- Upper bones that a weapon clip does not key (reload and bolt leave the spine and head alone) are filled with the hold pose at load time.
- Face bone tracks are removed from every clip except `death`. Code blinks the trooper every 2–5 s.
- **Lobby clips** (whole body, assault rifle in `weapon.R`): `lobby_idle` (2.67 s, loop), `lobby_rifle_up` (3.0 s, one-shot: rifle up on the shoulder), `lobby_scan` (4.0 s, one-shot: looks around with a wink). Used by the lobby (`createLobbyCharacterView`, `LOBBY_ANIMATION` in `data/lobby.ts`): loop + a one-shot every 6–10 s, cross-faded.
- **Special / Ult clip (Ryan):** **`rifle_burst`** (`Trooper_rifle_burst`, `0–84`, 3.50 s at 24 fps, whole-body one-shot, `weapon: 'assault_rifle'`): reaches back over his right shoulder `f0–6` (`weapon.R` hidden `0.001` until `f6`), whips the assault rifle forward off his back into a braced two-handed tactical firing crouch `f6–15` with left-eye squint, fires **20 rapid full-auto rounds** (`f16–75`, 3 frames/round, exact **20 fire frames `[16, 19, 22, 25, 28, 31, 34, 37, 40, 43, 46, 49, 52, 55, 58, 61, 64, 67, 70, 73]`**) with punchy shoulder kick, muzzle climb and subtle horizontal suppression sweep across the horde, then settles cleanly into ready rifle guard `f76–84` (`head_face_dead = 0.0`, 61 total actions in `trooper_base.blend` / `.glb` / `_game.glb`). Previews: `art/previews/gemini/char_trooper/`.
- **Known export issue:** `head_eye_open_L` has **location** keyframes with bad values (metres away from the head) in `idle`, `death`, `lobby_idle` and `lobby_scan`, so an eye flies off when those face tracks play. The code keeps only the **scale** tracks of the face nodes when a clip plays its face (`death`, the lobby one-shots); in the `lobby_idle` loop the code drives the face (blink), like in the run, and it also resets `head_eye_open_L` (clips scale it to 0 for the wink). Fix in Blender: clear the location keys of the face nodes (only scale should be keyed).

Game usage (Three.js): `AnimationMixer`; `idle`/`run` cross-fade by speed; `shoot` should be layered on the upper body (arms/spine) over `run`; `hit` is a short additive/one-shot; `death` clamps on the last frame (`clampWhenFinished = true`, `LoopOnce`).

Known limitation: from the top-down game camera the arms are mostly hidden under the head, so `shoot` and `melee` read through the weapon in the hand, not the arms.

## Playable characters [provisional until the user approves]

All playable characters share the same ~1.0 m height, `TrooperRig` bone hierarchy (including all 6 face bones and `weapon.R` palm socket), single-mesh flat-material `prepareCharacter()` merge, and **all 57 standard Trooper gameplay animations** (core locomotion/hit/death/melee + all 16 weapon `hold_*`, `fire_*`, `reload_*`, `pump_*`, `bolt_*` clips renamed `<MeshName>_*`). Male characters keep the standard Trooper body proportions; **Mystic** (female) uses a slimmer, lighter silhouette (~11% narrower head & slimmer waist/arms) while preserving the exact `TrooperRig` bone positions so every weapon aligns seamlessly. Each character adds its own **custom lobby clips** (`<MeshName>_lobby_*`), stripped by `prepareCharacter()` to `lobby_*`.

Preview lineups: `art/previews/gemini/playable_lineup.png` (first 4), `art/previews/gemini/playable_lineup_all6.png` (all 6).

In the game (2026-12-19): Trooper, Ninja, Cowboy, Pirate, Mystic, Miner and Rambo (id `gunner`, since 2026-12-24) are loaded by `render/characters.ts` (`players` map, Trooper as fallback), with lobby clips and weapon per model in `LOBBY_ANIMATIONS` (`src/data/lobby.ts`). The Mystic's `hand_card` / `hand_puff_*` and the Miner's `hand_bomb` bones rest at scale 0 (`HAND_PROP` in `prepareCharacter`), so only their lobby clips show them.

| Character | Files | Mesh | Tris | Mats | GLB | Lobby weapon | Custom lobby clips (24 fps) |
|---|---|---|---|---|---|---|---|
| **Ninja** | `art/characters/ninja.blend` / `.glb` / `_game.glb` | `Ninja` | 18,396 | 16 | 1,328 KB | `katana` | `lobby_idle` (0–64, 2.67 s, loop: hands pressed together praying cleanly in front of chest via natural shoulder protraction; `weapon.R` scaled `0.001` so katana stays sheathed on back); `lobby_katana` (0–128, 5.33 s, one-shot: draws katana from back, 360° blade spin, holds katana **horizontally** across chest while running left hand along the blade edge with focused squint, diagonal slash, sheathes back); **`dash_katana`** (0–58, 2.42 s, one-shot gameplay/skill clip: draws katana from back sheath `f0–13`, coils low locking **both hands** firmly onto the katana handle `f14–15`, launches into a **1.21 s** (`~1.2 s`) explosive aerodynamic **forward dash** `f15–44` thrusting the curved katana blade straight forward `-Y` with both hands on the hilt, then brakes smoothly into a two-handed guard `f44–58`) |
| **Cowboy** | `art/characters/cowboy.blend` / `.glb` / `_game.glb` | `Cowboy` | 19,232 | 20 | 1,415 KB | `revolver` | `lobby_idle` (0–64, 2.67 s, loop: gunslinger showdown stance with hands poised out to the sides; `weapon.R` scaled `0.001`); `lobby_revolver` (0–104, 4.33 s, one-shot: quick-draw, 720° double trigger-guard flourish spin, dead-eye aim with left-eye squint, reverse spin, holsters back into hip belt); **`fan_revolver`** (0–56, 2.33 s, fast one-shot gameplay/skill clip — Red Dead Redemption "Fan the Hammer": quick-draw `f0–5` into low wide hip-fire crouch with dead-eye squint, fires **6 rapid shots** slapping `revolver_hammer` with the left hand in a wide circular fanning arc + sharp upward muzzle-kick recoil on every shot at exact **fire frames `[8, 13, 18, 23, 28, 33]`** (`0.333, 0.542, 0.750, 0.958, 1.167, 1.375 s`), then rides the 6th-shot upward kick directly into a fast **720° double backward trigger-guard revolver spin flourish** `f35–51` held clear out to his right side as both eyes open, snapping cleanly forward into gunslinger guard `f51–56`) |
| **Pirate** | `art/characters/pirate.blend` / `.glb` / `_game.glb` | `Pirate` | 18,146 | 20 | 1,330 KB | `cutlass` | `lobby_idle` (0–64, 2.67 s, loop: grounded pirate captain breathing stance holding cutlass sabre forward-up); `lobby_threaten` (0–84, 3.50 s, one-shot: menacing double cutlass sweep left → right); `lobby_arrr` (0–80, 3.33 s, one-shot: throws head back, thrusts cutlass sabre high skyward with squinting pirate laugh `"AHHHRRR!"`); **`cutlass_spin`** (0–48, 2.00 s, one-shot gameplay/skill clip: coils back-right `f0–8` (`-50°`), then erupts into **3 full continuous 360° whirlwind spins** (`1080°` total, `f8–38` / 1.25 s, exact front-cleave frames **`[18, 28, 38]`**) with his right sword arm extended wide outward slicing the gleaming curved cutlass horizontally around him and a fierce squinting pirate grin + subtle whirlwind hop, braking cleanly with a forward follow-through slash `f38–48` back into ready guard) |
| **Mystic** *(female)* | `art/characters/mystic.blend` / `.glb` / `_game.glb` | `Mystic` | 19,578 | 19 | 1,494 KB | none (unarmed; built-in `hand_card`, `hand_card_deck`, `hand_puff_a`, `hand_puff_b` bones — all match `HAND_PROP`) | `lobby_idle` (0–64, 2.67 s, loop: poised mystic stance with gentle breathing sway; `weapon.R` scaled `0.001`, card/deck/puff bones `0.0`); `lobby_tarot` (0–192, 8.00 s, one-shot: slow, fluid two-handed routine — raises right arm into a waiter-tray **V** (low elbow, rising forearm, flat horizontal `hand.R` with palm facing ceiling, empty before puff at f30), magic smoke puff reveals a dainty tarot card floating upright 2–3 cm above the center of her palm (`z ≈ 0.46–0.55`, subtle `< 1 cm` bob), turns head right watching the card spin 360° vertically like a top, then turns head left and raises her **left hand** forward-up (`hand.L` tip pointing up, back of hand facing her face) gently tilting it twice to admire her nails while her right waiter-V tray stays steady with the floating card, blinks, then glances back and **closes/curls her raised right hand** (`f150–162`) to dissolve the card in an exit smoke puff (`f158–173`, card 100% vanished by `f166`) **before** smoothly lowering both empty arms back to idle (`f168–190`)); **`tarot_barrage`** (0–96, 4.00 s, one-shot gameplay/skill clip: levitates smoothly into mid-air (`+0.185 m`) folding her legs symmetrically into the **butterfly stretch** pose `f0–14` with knees splayed wide outward and slippers meeting in front center, opens her flat left palm forward as a magic smoke puff (`f14–24`) reveals a layered 3D tarot **deck** (`hand_card_deck`) on her palm, then fires **8 rapid palm-swipe tarot card throws** (`f24–71`, 6 frames/card, exact **throw frames `[26, 32, 38, 44, 50, 56, 62, 68]`** = `1.083..2.833 s`) sliding her right palm briskly forward across the top of the deck to launch spinning flat cards (`hand_card`) in a dynamic fan spread while levitating, dissolves the deck in an exit puff `f72–82`, and floats gracefully back down to standing idle `f82–96`; `hand_card_deck` keyed `0.0` in all other 59 clips) |
| **Miner** | `art/characters/miner.blend` / `.glb` / `_game.glb` | `Miner` | 19,150 | 34 | 1,608 KB | built-in: a copy of the pickaxe (`art/weapons/pickaxe.glb` at 75 %, handle shortened to 0.19 m) glued upright onto the **left (`+X`) side wall of the backpack** in true rest pose (`y = 0.198`, handle half sunk flush into the pack's `+X` wall, held by two leather straps with steel rivets + sewn leather tabs, curved head lying front-to-back cleanly above the leather flap, butt at pack bottom, weighted to `spine` in every clip); 3 sticks of dynamite in leather straps on the left side of the belt (the front one is bone `belt_bomb`, under `hips`), a lit single stick in the hand (`hand_bomb` + `hand_bomb_spark` under `hand.L`), and the giant **7-stick dynamite bundle** matching `art/props/dynamite_bundle.glb` (`hand_bomb_bundle` + `hand_bomb_bundle_spark` under `hips`, both matched by `HAND_PROP` and keyed `scale = 0` in all other 60 clips) | `lobby_idle` (0–64, 2.67 s, loop: relaxed breathing, empty hands; the right arm comes from the gameplay `idle`); `lobby_dynamite` (0–104, 4.33 s, one-shot: takes the dynamite from the belt (20), tosses it up and catches it twice (release 40 / 62, catch 54 / 76), winks and puts it back (88)); `throw_dynamite` (0–36, 1.50 s, one-shot: snatches front belt stick `f7`, overhand wind-up `f7–17`, releases single lit stick at `f22`); **`aim_bundle`** (0–48, 2.00 s, **seamless loop**: planted two-handed aiming stance holding the sizzling 7-stick dynamite bundle `hand_bomb_bundle` out in front with both gloves, squinted aim & subtle heavy-weight breathing sway); **`throw_bundle`** (0–40, 1.67 s, one-shot starting seamlessly from `aim_bundle` `f0`: poised aim hold `f0–5`, heavy knee-bend dip wind-up `f5–11`, explosive two-handed forward-up heave releasing the 7-stick bundle at exact **release frame `f17`** (`0.708 s`), tumbling launch arc `f17–23` for `dynamite_bundle.glb` projectile hand-off, follow-through & recovery `f23–40`). Lobby/throw clips scale `weapon.R` to 0.001 (empty-handed; `LOBBY_ANIMATIONS` gives him the pistol like the Mystic). Dropped (2026-12-20, user): the pickaxe in his hand and the threat with it, whose arm kept reading as broken. Built by `art/characters/miner_lobby.py` (base lobby) + `hand_bomb` / `hand_bomb_bundle` keyed scale 0 in all non-using clips |
| **Rambo** | `art/characters/rambo.blend` / `.glb` / `_game.glb` | `Rambo` | 20,102 | 21 | 1,581 KB | `m60` | `lobby_idle` (0–64, 2.67 s, loop: relaxed grounded low-ready stance holding the M60 aimed downward toward the south ("mira no sul") at a clean side-profile angle in the lobby camera with subtle heavy-gunner breathing & natural blink `f41–45`; M60 clears floor by `5.3 cm`); `lobby_belt` (0–156, 6.50 s, one-shot, synced frame-by-frame with **`m60_lobby_belt`** in `art/weapons/m60.glb`: smoothly raises & levels the M60 forward `f0–20`, flips the hinged top feed cover `m60_cover` wide open `f24–34`, lifts the articulated 15-round brass ammo belt `m60_belt` (`f46–62`) cleanly onto the top/front of his cupped left palm & fingers (`5.2 mm` palm-to-`belt_04` precision, zero hand clipping, full gleaming brass/copper chain cascading visibly in front of his hand), holds a **rock-solid steady stance with a locked, intense gaze** (`f62–94`, zero swaying or head-roll wobble, single crisp blink `f78–82`) directly at the ammo belt, returns and seats the belt back into the open feed tray `f94–116`, slams `m60_cover` firmly shut with subtle weapon recoil `f123–134`, and lowers the M60 smoothly back to exact `lobby_idle` `f0` resting pose at `f156`); **`power_up`** (0–40, 1.67 s, one-shot special/ult activation: simple, controlled Super-Saiyan-style power-up with **no screaming mouth** (`head_mouth_alive = 1.0`, `weapon.R` scaled `0.001`) — plants wide & coils both fists tightly in front of chest `f0–11`, triggers a brief focused blink `f13–15` into a crisp chest-out muscular flex with both arms braced outward-downward and subtle high-frequency aura tension `f16–27`, then releases cleanly back to neutral combat stance `f27–40`) |

Design details (all following Detail Discipline — zero floating parts, `FrontSide` backface-culling verified, Trooper-matched sleek dark smiles, `head_face_dead = 0.0` explicitly keyed on every lobby clip):
- **Ninja:** fitted matte-black shinobi **durag / skullcap** with raised charcoal midline seam, soft hem cuff, and draped rear durag cape, topped with a bold red shinobi headband (riveted steel forehead plate & twin back tails layered over the durag), black-and-white **Adidas Tang Jacket** (Mandarin collar, 4 horizontal white *pankou* frog-button closures, white 3-stripes down sleeves, chest emblem), black pants, utility belt with left **shuriken** pouch & right **kunai** sheaths, and a back-slung katana inside a strapped sword bag/scabbard. Previews: `art/previews/gemini/char_ninja/`.
- **Cowboy:** wide-brimmed pinched-crown Stetson hat with leather band & brass buckle, classic Western horseshoe mustache, red-burgundy-navy buffalo plaid flannel shirt with snapped chest pockets & pearl buttons, crimson neck bandana, blue jeans, wide western belt with large gold rodeo buckle + dropped leather holster belt with brass cartridges & right-hip holster, brown western boots with spurs. Previews: `art/previews/gemini/char_cowboy/`.
- **Pirate:** wide gold-trimmed captain hat with centered skull & crossbones and sweeping crimson feather plume over a red knotted bandana, eye patch over the right eye (`-X`, keeping left eye `+X` open/blinking/winking), curled mustache & cleanly spaced chin goatee below the mouth, gold hoop earring, open crimson captain's frock coat with gold lapels, buttons, epaulettes & folded cuffs over a laced cream shirt, crimson/gold sash, heavy brass-buckled belt with left-hip scabbard, dark breeches & tall folded-cuff buccaneer boots. Previews: `art/previews/gemini/char_pirate/`.
- **Mystic (female):** slimmer, lighter feminine silhouette (same ~0.99 m height & `TrooperRig` sockets, plus deform bones `hand_card`, `hand_puff_a`, `hand_puff_b` under `hand.R` keyed to scale `0.0` in all 58 non-tarot clips so the palm-sized 3D tarot card and cartoon smoke puffs stay hidden during gameplay & idle) with sleek, uncluttered clothing — magenta-plum wrapped headscarf/turban with violet top-back hair bun, turquoise & gold forehead medallion, and tapered rear silk veil; feminine oval eyes with delicate winged outer lashes (weighted to the eye bones), arched violet brows, warm smile, gold hoop earrings; smooth violet cropped tunic with pink yoke & gold hem trim, exposed warm-tan midriff, double gold wrist bangles, smooth golden-ochre flared trousers (`calça pantalona`), and dark-violet pointed slippers. Previews: `art/previews/gemini/char_mystic/`.
- **Miner:** standard Trooper proportions with smooth, uncluttered workwear — bright yellow hard-hat with center ridge, flared brim, and steel-rimmed glowing front headlamp; bushy white eyebrows, chunky white mustache cleanly above the Trooper smile, and an analytically surface-wrapped snowy-white miner beard cleanly below the mouth (zero mouth intrusion or chin flaps); smooth crimson-red short-sleeve henley shirt with subtle X-lace V-collar, bare forearms, heavy brown leather work gloves, smooth leather belt + silver buckle, compact red-brown back pack, dark-navy work pants, and sturdy dark-charcoal boots. Previews: `art/previews/gemini/char_miner/`.
- **Rambo:** standard Trooper proportions with rugged action-hero styling — low, smooth, close-cropped jet-black hair (zero quiff/tupete, clean sideburns framing ears), bold crimson red cloth headband across the forehead with tied back knot & twin draped cloth tails, warm tanned skin & bare muscular arms, smooth uncluttered heather-gray tank top (`regata cinza lisa`) with sturdy shoulder straps and a compact centered U-neckline revealing a clean tanned neck (zero neck artifact) + soldier-style metallic ball-chain necklace with twin shiny steel dog tags, diagonal **pure linked metallic brass-and-copper machine-gun ammunition belt** (zero leather strap, tightly packed cartridges connected by thin M13 steel link clips flush across chest & back), dark charcoal combat trousers, brown leather belt with steel buckle and flush right-hip molded leather holster holding a chunky gunmetal pistol, and heavy black combat boots grounded at `z = 0`. Previews: `art/previews/gemini/char_rambo/`.

## Weapons

- Separate model per weapon: `art/weapons/<id>.blend` / `.glb`.
- **Slightly more realistic** than the characters, but still chunky and readable from the top camera.
- Origin at the grip (where the hand holds it), barrel/blade pointing forward (-Y in Blender). An empty named `muzzle` at the barrel tip (where shots/flash spawn).
- Up to ~12k tris (raised Dec 2026). Rarity variants = color/material swaps of the same mesh.

### Weapon models (first set) [provisional until the user approves]

Files: `art/weapons/weapons.blend` (one collection per weapon; build scripts in the text blocks `gun_lib` / `gun_builds`), one `.glb` per weapon in `art/weapons/`, previews in `art/weapons/previews/` (`weapons_sheet.png`).

Style: more realistic than the characters (real proportions, beveled hard-surface parts, metal / polymer / wood materials), modeled at real size and scaled by **0.55** to game size (the characters are ~1 m tall).

| Weapon | File | Game length | Tris | Moving parts (children) |
|---|---|---|---|---|
| Assault rifle (M16-style, carry handle, quad rail) | `assault_rifle.glb` | ~0.61 m | ~5.6k | `assault_rifle_mag` |
| SMG (MP5-style, retractable stock) | `smg.glb` | ~0.41 m | ~2.8k | `smg_mag`, `smg_charging_handle` |
| Pump shotgun (870-style, wood) | `shotgun.glb` | ~0.67 m | ~2.6k | `shotgun_pump` (slides along -Y/+Y) |
| Bolt-action sniper (tactical stock, scope) | `sniper.glb` | ~0.78 m | ~3.4k | `sniper_bolt` (rotates up + slides back), `sniper_mag` |
| Pistol (Glock-style, polymer frame) | `pistol.glb` | ~0.10 m | ~2.0k | `pistol_slide` (cycles back on each shot), `pistol_mag` |

Every weapon: origin at the **grip** (where the right hand holds), barrel along **-Y** in Blender, empties `<id>_muzzle` (shot origin) and `<id>_grip_l` (left-hand support point for animations); the shotgun also has `shotgun_loading_port` (where shells go in). Each moving part has its own origin at its pivot, so fire/reload animations (code or Blender) only move that child.

**Fire animations** (24 fps, action/clip `<id>_fire`, played once per shot; it moves the weapon root around the grip, so it adds on top of whatever the character is doing):

| Weapon | Clip | Frames | Motion |
|---|---|---|---|
| Assault rifle | `assault_rifle_fire` | 0–6 (0.25 s) | kicks back ~3 cm + 3° muzzle climb, returns |
| SMG | `smg_fire` | 0–4 (0.17 s) | small kick back + 2°, fast (full auto) |
| Sniper | `sniper_fire` | 0–14 (0.58 s) | strong kick back + 6°, slower return |
| Shotgun | `shotgun_fire` | 0–14 (0.58 s) | small kick back, then the muzzle rises ~11°, gentle return |
| Pistol | `pistol_fire` + `pistol_fire_slide` | 0–8 (0.33 s) | snaps up ~7° with a small kick; the slide flies back and returns (play both clips together) |

A weapon clip named `<clip>_<part>` (the pistol's `pistol_fire_slide`) plays together with `<clip>`. The game restarts the clip on each shot with the same `timeScale` as the character's `fire_<w>`. Muzzle flash, shell ejection and projectile are code. **Pumping the shotgun, working the sniper bolt and reloads are not weapon-only animations:** they are made together with the character (the left hand moves the pump/bolt/mag), with the weapon's moving child keyed in sync with the character action.

### Weapon models (second set) [provisional until the user approves]

Same file and rules as the first set (`weapons.blend`: build code in the text blocks `gun_builds_2`, clips/export in `gun_anims_2`, previews in `gun_previews_2`), one `.glb` each, previews `art/weapons/previews/weapons_sheet_2.png` (side), `weapons_sheet_2_34.png`, `weapons_2_fire.gif`, `weapons_2_reload.png`. HUD icons are already generated (`src/ui/weaponIcons/<id>.png`). Wired into the game (`src/data/weapons.ts`, `render/weapons.ts`; pump/bolt cycles in `CYCLE` of `render/characters.ts`).

| Weapon | Id / file | Class | Game length | Tris | Moving parts (children) |
|---|---|---|---|---|---|
| M1911 pistol (walnut stocks) | `m1911.glb` | pistol | ~0.14 m | ~2.7k | `m1911_slide`, `m1911_mag` |
| Revolver (4" M&P style, wood grip) | `revolver.glb` | pistol | ~0.15 m | ~2.8k | `revolver_hammer`, `revolver_crane` → `revolver_cylinder` |
| Springfield (M1903 bolt action, wood) | `springfield.glb` | sniper | ~0.61 m | ~3.1k | `springfield_bolt`, `springfield_clip` (stripper clip, hidden at rest) |
| Sawed-off pump (bird's-head wood grip) | `shotgun_short.glb` | shotgun | ~0.38 m | ~2.3k | `shotgun_short_pump`, `shotgun_short_shell` (hidden at rest) |
| Tactical pump (pistol grip, adjustable stock, rails) | `shotgun_tactical.glb` | shotgun | ~0.56 m | ~4.2k | `shotgun_tactical_pump`, `shotgun_tactical_shell` (hidden at rest) |
| Uzi (mag in the grip, folding stock open) | `uzi.glb` | smg | ~0.33 m | ~2.8k | `uzi_mag`, `uzi_charging_handle` (top knob) |
| SCAR (tan, full-length rail) | `scar.glb` | rifle | ~0.59 m | ~3.6k | `scar_mag` |
| AK-47 (red wood, curved mag) | `ak47.glb` | rifle | ~0.58 m | ~3.7k | `ak47_mag`, `ak47_bolt` (carrier handle, right side) |

Empties as in the first set: `<id>_muzzle`, `<id>_grip_l`, and `<id>_loading_port` on the shotguns. Each weapon copies the grip origin convention of its class weapon and has its own dedicated Trooper animations (`hold_<id>`, `fire_<id>`, `reload_<id>`, plus `pump_shotgun_short`, `pump_shotgun_tactical`, `bolt_springfield`) synced frame-by-frame to its moving parts; clip lengths match its class too:

| Clip | Frames | Motion |
|---|---|---|
| `m1911_fire` + `m1911_fire_slide` | 0–8 | like the pistol: snaps up ~7°, slide flies back |
| `revolver_fire` + `revolver_fire_hammer` + `revolver_fire_cylinder` | 0–8 | bigger snap (~9°); hammer falls; cylinder turns one chamber (60°) |
| `springfield_fire` | 0–14 | strong kick back + 6° |
| `springfield_bolt_cycle` | 0–16 | bolt up, back, forward, down (like `sniper_bolt_cycle`) |
| `shotgun_short_fire` / `shotgun_tactical_fire` | 0–14 | kick, muzzle rises ~14° (sawed-off) / ~10° (tactical) |
| `<shotgun>_pump_action` | 0–12 | pump back and forward |
| `uzi_fire` | 0–4 | small fast kick (full auto) |
| `scar_fire` | 0–6 | kick back + 3° |
| `ak47_fire` + `ak47_fire_bolt` | 0–6 | kick back + 4°; carrier handle flies back |
| `<id>_reload` | pistols 0–36, smg 0–42, rifles 0–44, springfield/shotgun_short 0–64, shotgun_tactical 0–88 | m1911: mag drops, slide racked; revolver: cylinder swings out (crane, ~80°), turns, swings back; springfield: bolt open, stripper clip pushed in, bolt closed; shotguns: 5 shells (short) / 8 shells (tactical) into the loading port, then a pump; uzi: mag drops out of the grip, top knob racked; scar: mag swap like the M16; ak47: mag rocked forward and out, then the carrier handle |

Note on the `GRIP` tuple of `GB(...)`: it is read as (x, y, z), so the first set sits a few cm sideways (x = -GRIP[0] × 0.55) and its origin is at y = 0 (trigger area), not at the grip. The second set keeps the same tuples on purpose so the class animations line up; fix both sets together, with the Trooper hold animations, if it ever matters.

### M60 light machine gun [provisional until the user approves]

User 2026-12-24, from a photo. Class `lmg`. Collection `m60` in `weapons.blend`, built, animated, exported and rendered by `art/weapons/build_m60.py` (safe to run again: it replaces the collection). ~11.8k tris, game length ~0.64 m, same `GRIP` as the rifles.

- **Children:** `m60_cover` (feed cover, hinged at the front), `m60_belt` (15 rounds hanging on the gun's left; an armature, see below), `m60_bolt` (charging handle, right side). Empties `m60_muzzle`, `m60_grip_l`. The bipod is part of the body, open like in the photo.
- **Clips:** `m60_fire` 0-4 (short heavy kick) with `m60_fire_belt` (the belt climbs one round) and `m60_fire_cover` (rattle); `m60_reload` 0-84 (3.5 s: cover up, old belt off, new belt in, cover shut, charging handle); **`m60_lobby_belt`** 0-156 (6.50 s, synced with `Rambo_lobby_belt`: `m60_cover` opens `f24–34` and slams shut `f123–130`; `m60_belt` lifts out into Rambo's left hand `f46–96` while all 15 `belt_01..15` bones flex and sway naturally on local Z, then seats back to exact rest by `f116–156`).
- **The belt has bones** (user 2026-12-24, for lobby animations): `m60_belt` is an armature with a chain of 15, one per round, `belt_01` at the tray to `belt_15` at the free end; the mesh is `m60_belt_mesh`, each round fully on its own bone. Rotating the bones on **local Z** curls the belt; moving the `m60_belt` object moves it whole (that is all `fire` and `reload` do). Copies of the weapon need `SkeletonUtils.clone`.
- **Belt in a lobby clip:** the belt belongs to the gun, so its motion goes in a clip of the gun. `m60_<name>` in `m60.glb` plays together with the character's one-shot `<name>` (e.g. `m60_lobby_belt` with `Rambo_lobby_belt`), from the same frame. Keep both the same length, and end the belt at rest.
- **Trooper clips** `hold_m60` 0-24, `fire_m60` 0-4, `reload_m60` 0-84: `art/characters/m60_anims.py`, with the helpers of `weapons_set2_anims.py`. `-- preview <dir>` renders check frames without saving.
- **Only the Trooper has these clips.** The other playable characters have the same skeleton, so the game lends them the `hold_` / `fire_` / `reload_` clips their file does not have (`shareWeaponClips` in `render/characters.ts`). New weapons no longer need to be copied to every character.

### Quality pass (Dec 2026)

Every weapon mesh was rebuilt with more detail (budget raised to **≤ 12k tris per weapon**, the APK has room): round parts with 2× segments, 3-segment bevels, and extra parts on all of them (pins, screws, grip texture, flutes, stippling, sling studs/loops, mag ribs, knurling; leather sling on the Springfield; wavy hamon, iron tsuba and ray-skin wrap on the katana...). The revolver was rebuilt (slimmer grip with checkered panel, shaped frame, lower hammer spur). Only the mesh data was swapped: objects, pivots, empties, NLA clips and glTF node transforms are unchanged (checked against the old .glb files). Code in the `weapons.blend` text blocks `gun_quality` (wraps `GB`, runs the `gun_builds` / `gun_builds_2` functions into temporary collections, swaps the meshes) and `gun_quality_2` (second-set details, `build_revolver_v2`, melee builders). All 16 weapons: ~4.1 MB of .glb.

| Weapon | Tris | Weapon | Tris | Weapon | Tris |
|---|---|---|---|---|---|
| pistol | 3.7k | m1911 | 4.6k | uzi | 6.1k |
| assault_rifle | 8.9k | revolver | 6.3k | scar | 6.3k |
| smg | 5.4k | springfield | 6.0k | ak47 | 7.0k |
| shotgun | 5.9k | shotgun_short | 5.4k | knife | 1.7k |
| sniper | 7.5k | shotgun_tactical | 6.9k | katana / axe | 3.9k / 2.5k |

### Melee weapons [provisional until the user approves]

Same file (`art/weapons/weapons.blend`), one `.glb` each, preview `art/weapons/previews/melee_sheet.png`. Same rules as the guns: real proportions × 0.55, origin at the grip (right hand), tip toward **-Y**; the **cutting edge faces +X** (the direction of the `melee` swing, which sweeps toward the character's left). Single mesh each (no moving parts). Empties `<id>_tip` and `<id>_blade_base` give the segment for a slash trail / hit check.

| Weapon | File | Game length | Tris | Extra empties |
|---|---|---|---|---|
| Tactical knife (black, serrated spine) | `knife.glb` | ~0.17 m | ~0.7k | |
| Katana (gold tsuba, wrapped handle) | `katana.glb` | ~0.57 m | ~1.4k | `katana_grip_l` (two-handed) |
| Fire axe (red head with pick, rubber grip) | `axe.glb` | ~0.51 m | ~0.7k | `axe_head` instead of `axe_tip` |
| Pirate cutlass (curved clipped-point sabre, brass D-guard knuckle bow, black grip with brass wire wrap) | `cutlass.glb` | ~0.48 m | ~1.8k | `cutlass_grip_l`; no own character clips yet: plays `hold_katana` / `fire_katana` (`CLIP_SOURCE` in `render/characters.ts`). Generator: text block `cutlass_build` in `weapons.blend` (builds, exports and renders `previews/cutlass.png` / `_34.png`) |
| Pickaxe (plain wood handle, black curved head with two worn points) | `pickaxe.glb` | ~0.50 m | ~1.0k | `pickaxe_head` (+X point); a melee weapon since 2026-12-24 (user). Own Trooper clips, `hold_pickaxe` 0-24 and `fire_pickaxe` 0-26 (`art/characters/pickaxe_anims.py`; the other characters borrow them): lifted on his right, because the big head leaves no room above it, then brought down in front; the point is on the ground on frame 10 (0.417 s, `MELEE_IMPACT`). Preview `previews/pickaxe_strike.gif`. `miner_lobby.py` builds a smaller copy onto the Miner's backpack. Built by `art/weapons/build_pickaxe.py` from the palette of `weapons.blend` (which it never saves) |

Swings are character animations (the weapon just follows `weapon.R`).

### HUD icons

The weapon bar uses white silhouettes in `src/ui/weaponIcons/<id>.png`. They are generated by `bun scripts/weaponIcons.ts art/weapons/previews src/ui/weaponIcons <id>...` from `art/weapons/previews/<id>.png`, which must have a flat background, the weapon seen from the side and the muzzle or tip to the left. A pixel counts as weapon when it differs from the most common color (the background); render noise and stray specks are ignored. Each icon is cropped and fit into 240×72.

When a weapon or its preview changes, regenerate its icon. A new weapon needs an icon too, or its slot shows no picture.

### Mod icons

Weapon mods (MODIFICAR screen) use small 3D models rendered as icons, not added to the weapon models. They are built by `art/weapons/mods/build_mod_icons.py` (also saved inside `art/weapons/mods/mods.blend` as the text block `build_mod_icons`), one collection `mod_<modId>` per mod, same palette as `weapons.blend` but a little lighter for the dark UI. Glows use a low emission strength so they stay saturated under the Standard view transform.

Regenerate all icons (256 px PNG, transparent, 3/4 view, framed automatically):

`D:/apps/Blender/blender.exe -b --factory-startup --python art/weapons/mods/build_mod_icons.py -- "<repo>/src/ui/modIcons" art/weapons/mods/mods.blend [id,id,...]` (absolute output folder: Blender writes a relative one under the root of the drive)

The game picks them up by id from `src/ui/modIcons/<modId>.png` (`modIconUrl`). A new mod needs a model function in the script, or its node shows no picture.

## Exporting (glTF)

Select the rig and the mesh, then `File → Export → glTF 2.0 (.glb)`:
- Include: Selected Objects. +Y Up.
- Animation: mode **Actions**, Always Sample Animations on. Export deforming bones only = off (keeps `root` and `weapon.R`).
- Check the export lists all 6 animations.

## Rules for other agents

- Never change the proportions, bone names, or animation names of the template without asking the user; they are shared by every character.
- New animations are added to the template first, then copied to each character (weapon clips are not copied: the game borrows them from the Trooper, see "M60 light machine gun").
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
| Walker (organic draped torn shirt w/ jagged frayed-thread rips, collar, button placket, belt, bandages, stitched patch & limb scars, bare feet w/ nails) | `art/characters/zombie_walker.blend` / `.glb` / `_game.glb` | 8,573 |
| Knight (solid-lined open-face helmet w/ nasal guard, flush gold rivets & layered crimson plume, sculpted cuirass w/ gold cross, gorget, draped half-cape, coaxial 2-lame pauldrons, vambraces, gauntlets, curved hip tassets, tabards, greaves, poleyns & articulated sabatons) | `art/characters/zombie_knight.blend` / `.glb` / `_game.glb` | 9,378 |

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


## Bosses

Three bosses to start (they drop the Mystery Box keys; see DESIGN.md "Mystery Box"). Sizes are relative to the measured Trooper: **1.02 m tall, 0.70 m max width, collision radius ~0.45 m**. Same style as the Trooper (round head, flat colors), 1 unit = 1 m, origin at the feet, facing -Y in Blender.

| Boss | Status | Height | Width | Collision radius | Notes |
|---|---|---|---|---|---|
| **Brute** ("bombadão") | [approved] | ~2.00 m | ~1.68 m | ~0.85 m | 2× taller, ~2.4× wider than the soldier. Small head with the exact Zombie Walker face (+ `X X P` dead face), huge muscular shoulders/arms/fists, dirty torn yellow shirt, standard denim shorts with leather belt + brass buckle, short sturdy legs. Slowest. |
| **Werewolf** | [provisional until the user approves] | ~1.84 m hunched (~2.09 m upright w/ ears) | ~1.58 m rest (~2.32 m wide idle claws) | ~0.82 m | Same hulking muscular build ("bombado") as the Brute (user's call). Charcoal/silver spiky wolf fur, fierce icy-blue eyes, animated jaw & fangs, bushy tail, 4-clawed slashing paws, torn laced brown leather shorts, digitigrade legs. Fast melee predator + wind-breath special. |
| **Mage** | [provisional until the user approves] | ~1.0 m body (~1.91 m top of wizard hat floating on cloud) | ~1.20 m (cloud ~1.05–1.20 m) | ~0.60 m (the cloud) | **Normal zombie size** with the exact Zombie Walker face (+ `X X P` dead face), long flowing snowy-white beard, starry royal-blue wizard robe & bent pointed hat with 3D gold stars, gnarled wooden staff with glowing cyan crystal, riding a stylized fluffy cartoon cloud (`cloud` bone inside `MageRig` so the whole boss stays 1 draw call). |

### Boss Brute (`boss_brute`) [approved]

- **Files:** `art/characters/boss_brute.blend` (generator embedded in text block `boss_brute_lib.py`), `art/characters/boss_brute.glb` / `boss_brute_game.glb` (~5.85k tris, 14 flat materials, compatible with `prepare()` single-mesh vertex-color merge), projectile `art/props/brute_rock.glb` (80 tris, r ≈ 0.35 m stylized mossy boulder). Previews: `art/previews/gemini/boss_brute/` (`brute_model_sheet.png`, `brute_attacks_sheet.png`, `brute_scale_lineup.png`).
- **Rig:** `BruteRig`, same bone names as `ZombieRig` (`root`, `hips`, `spine`, `head`, `head_face_alive`, `head_face_dead`, `upper_arm/forearm/hand.L/R`, `thigh/foot.L/R`) plus non-deform socket **`rock_socket`** (child of `root`, scaled 0 except during `Brute_throw` frames 8–31, where it tracks the boulder between both hands).
- **Animations** (24 fps, actions `Brute_<anim>`, match by suffix):

| Anim | Frames | Loop | Key timing / description |
|---|---|---|---|
| `idle` | 0–48 (2.00 s) | yes | Heavy hulking breathing, broad shoulders & fists sway |
| `walk` | 0–32 (1.33 s) | yes | Slow, earth-shaking lumbering stomp |
| `run` | 0–24 (1.00 s) | yes | Furious hunched charging bull-rush |
| `slam` | 0–40 (1.67 s) | no | Raises both arms clasped together overhead, smashes forward & down into the ground; **impact at frame 20 (0.833 s)** |
| `throw` | 0–48 (2.00 s) | no | Crouches to rip a boulder from the ground (`rock_socket` appears f8–11), hoists overhead (f22), hurls forward; **release at frame 31 (1.292 s)** (`rock_socket` hides at f32 when code spawns `brute_rock.glb`) |
| `hit` | 0–14 (0.58 s) | no | Heavy tanky flinch |
| `death` | 0–48 (2.00 s) | no | Heavy timber collapse backward, swaps to `X X P` dead face (`head_face_dead`) at frame 3; hold last frame |

### Boss Werewolf (`boss_werewolf`) [provisional until the user approves]

- **Files:** `art/characters/boss_werewolf.blend` (generator embedded in text block `boss_werewolf_lib.py`), `art/characters/boss_werewolf.glb` / `boss_werewolf_game.glb` (5,652 tris, 12 flat materials, compatible with `prepareCharacter()` single-mesh vertex-color merge). Previews: `art/previews/gemini/boss_werewolf/` (`werewolf_model_sheet.png`, `werewolf_attacks_sheet.png`) and full lineup `art/previews/gemini/boss_lineup_all.png`.
- **Rig:** `WerewolfRig` (`root`, `hips`, `spine`, `head`, `jaw`, `tail`, `head_face_alive`, `head_face_dead`, `upper_arm/forearm/hand.L/R`, `thigh/shin/foot.L/R`) plus non-deform VFX socket **`breath_socket`** at the snout tip (child of `head`, scaled `1` during `Werewolf_blow` frames 16–36, `0` otherwise).
- **Animations** (24 fps, actions `Werewolf_<anim>`, match by suffix):

| Anim | Frames | Loop | Key timing / description |
|---|---|---|---|
| `howl` | 0–56 (2.33 s) | no | **Entrance animation:** crouch coil (f0–10), rears tall throwing head straight up at the moon with jaw wide open & flexed clawed arms (f14–40), settles into predator idle |
| `idle` | 0–40 (1.67 s) | yes | Hunched predator attack stance (arms spread wide-outward, claws poised, chest breathing & snarling pant) |
| `walk` | 0–24 (1.00 s) | yes | Brisk agile crouched predator prowl |
| `run` | 0–16 (0.67 s) | yes | Blistering high-speed bounding wolf sprint, aggressive forward lean & tail streaming behind |
| `claw` | 0–26 (1.08 s) | no | Fast 1-2 double paw claw slash forward: **hit 1 (right paw) at frame 7 (0.292 s)**, **hit 2 (left paw) at frame 15 (0.625 s)** |
| `blow` | 0–48 (2.00 s) | no | **Big Bad Wolf wind-breath special:** deep chest inhale with **both arms swept far back** (f0–14), snaps snout forward blasting a sustained gale **frames 16–36 (0.667–1.500 s)** (`breath_socket` active) |
| `hit` | 0–14 (0.58 s) | no | Fierce snarling flinch |
| `death` | 0–44 (1.83 s) | no | Heavy beast collapse backward with bounce, swaps to `X X P` knocked-out wolf face (`head_face_dead`) at frame 3; hold last frame |

### Boss Mage (`boss_mage`) [provisional until the user approves]

- **Files:** `art/characters/boss_mage.blend` (generator embedded in text block `boss_mage_lib.py`), `art/characters/boss_mage.glb` / `boss_mage_game.glb` (7,134 tris, 16 flat materials, single-mesh vertex-color merge including cloud & staff), projectile `art/props/mage_lightning_orb.glb` (360 tris, crackling cyan/gold electric sphere). Previews: `art/previews/gemini/boss_mage/` (`mage_model_sheet.png`, `mage_attacks_sheet.png`) and full lineup `art/previews/gemini/boss_lineup_all.png`.
- **Rig:** `MageRig` (`root`, `cloud`, `hips`, `spine`, `head`, `head_face_alive`, `head_face_dead`, `upper_arm/forearm/hand.L/R`, `staff` under `hand.R`, `thigh/foot.L/R`) plus two non-deform VFX sockets at the crystal tip: **`staff_tip`** (origin for `Mage_beam` lightning bolts) and **`orb_socket`** (scaled `0 → 1` during `Mage_orb` charge frames 6–23, hides at f24 when code spawns `mage_lightning_orb.glb`).
- **Animations** (24 fps, actions `Mage_<anim>`, match by suffix):

| Anim | Frames | Loop | Key timing / description |
|---|---|---|---|
| `idle` | 0–48 (2.00 s) | yes | **Meditating on top of the cloud:** legs folded in lotus pose, left hand relaxed open, right hand firmly gripping the arcane staff upright clear of the hat brim, gentle out-of-phase cloud bob |
| `walk` | 0–32 (1.33 s) | yes | Gliding smoothly on the cloud **leaning slightly forward (~15°)**, staff held ready ahead |
| `run` | 0–24 (1.00 s) | yes | Faster pursuit glide **leaning further forward (~26°)**, cloud pitched & banking |
| `beam` | 0–120 (5.00 s) | no | Aims wizard staff **straight horizontally forward** channeling sustained lightning bolts from `staff_tip`; **active beam window frames 10–108 (0.417–4.500 s)** with electric recoil |
| `orb` | 0–40 (1.67 s) | no | Raises staff wide charging a lightning orb (`orb_socket` scales `0 → 1` f6–23), whips straight forward launching the orb at **release frame 23 (0.958 s)** (`orb_socket` hides at f24 when code spawns `mage_lightning_orb.glb`) |
| `hit` | 0–14 (0.58 s) | no | Startled wobble atop the cloud |
| `death` | 0–48 (2.00 s) | no | Cloud poofs & shrinks away (f0–14), Mage tumbles straight down onto his back resting on `z = 0` with bounce, swaps to `X X P` dead zombie face (`head_face_dead`) at frame 3; hold last frame |

Why these numbers:
- At the phone camera (distance 10, 55°) a 2 m boss fills ~20–25% of the screen height: big without hiding the action. Over ~2.5 m it starts to cover zombies and the player.
- The base doors are ~2.5 m wide: a radius up to ~0.85 m (1.7 m across) still fits through a broken door.
- Flying is visual only: in the simulation the mage stays on the (x, z) plane like everything else. [open] whether it may pass over low obstacles.
- Keeping `cloud` and `staff` inside `MageRig` preserves the engine's 1-draw-call `prepareCharacter()` merge while still allowing independent cloud bob, banking, and dissipation on `Mage_death`. Health, speed, attacks and which key each one drops are decided when bosses are implemented.

## Props: ammo crate / Mystery Box [provisional until the user approves]

Files: `art/props/ammo_crate.blend` / `.glb`, previews `art/props/previews/` (`ammo_crate_roulette.gif`). Old WWI-style wooden ammo crate placed in the map; it is the Mystery Box.

Parts: `ammo_crate` (body, origin on the ground), `ammo_crate_lid` (pivot on the back hinges), `ammo_crate_item` (empty: anchor where the weapon appears; **code parents the weapon model here**), `ammo_crate_glow` (light inside), `ammo_crate_beam` (soft light column), `ammo_crate_straw`, `ammo_crate_ropes`. 1.1 × 0.48 × ~0.4 m.

Clips (24 fps, each one animates every part it needs):

| Clip | Frames | What |
|---|---|---|
| `crate_open` | 0–14 | lid opens ~105° with a small bounce, inside glow turns on |
| `crate_close` | 0–14 | lid closes, glow off |
| `crate_roulette` | 0–110 (4.6 s) | lid opens, light beam, `ammo_crate_item` rises and floats while the weapons cycle |
| `crate_item_hover` | 0–48 loop | prize floating, waiting to be picked up |
| `crate_retract` | 0–28 | prize sinks back, light off, lid closes (picked up or timed out) |

**Roulette = code swaps the model, the animation gives the rhythm.** The body node has glTF extras: `roulette_swap_frames` = `[12,14,16,19,22,25,29,33,38,43,49,56,63,72,82,93]` (fast → slow), `roulette_prize_frame` = 93, `roulette_end_frame` = 110, `fps` = 24. On each swap frame show a random weapon from the box pool under `ammo_crate_item`; at `roulette_prize_frame` show the weapon that was actually drawn (decide it when the box is used). Then play `crate_item_hover` until pickup or timeout, then `crate_retract`. Weapons are shown lying sideways (barrel/tip toward +X, flat side to the camera). The `.blend` has a `roulette_preview` collection with the 8 current weapons cycling (only for viewing; not exported).

In game (`src/render/mysteryBoxView.ts`): at `MapDef.box` (start_base: (0, -4.7), against the north wall inside the base, front to the south), driven by the simulated roll (`world.box`, see DESIGN.md "Mystery Box"). The exported rest pose is the **open** crate, so the code starts it closed (end of `crate_retract`). `crate_roulette` follows the roll timer; after the prize goes to the player it floats ~0.6 s (`crate_item_hover`) and `crate_retract` closes it. The light is made in code: a warm point light over the crate that follows the `ammo_crate_glow` scale when open and pulses softly when the box can be opened; beam and glow are drawn additive. Clips are split per track, because `crate_item_hover` animates only the prize position and rotation: the lid, the light and the prize scale stay where `crate_roulette` left them. Prizes are scaled to ~0.6 m (up to 3×) so the pistol and the knife read.

Roulette swaps show weapons from the run's daily pool (DESIGN.md "Mystery Box"); for now that pool uses the existing weapons.

## Props: wall lantern

Files: `art/props/wall_lantern.blend`, `wall_lantern.glb`, previews in `art/props/previews/`.

- Origin on the wall it hangs on, front toward local +Z (~0.22 x 0.36 x 0.27 m). Empty `wall_lantern_light` marks the flame.
- In game (`src/render/propsView.ts`): `MapDef.props` with `y` = mount height; no collision. The glass is drawn unlit (it glows); a warm glow on the ground in front of it, only at night.

## Props: camp (tents and campfire)

Files: `art/props/camp.blend`, `camp_tent_a.glb` (green), `camp_tent_b.glb` (tan), `campfire.glb`, previews in `art/props/previews/` (`camp_props.png`, `campfire.gif`).

- Tents: origin on the ground, **entrance toward local +Z** (the door flaps). glTF extras `collision_box` = [width x, depth z]: tent_a [1.7, 2.1], tent_b [1.9, 2.4].
- Campfire: `campfire_loop` (flames + smoke, loop). Extras `collision_radius` 0.55. Flame/ember materials are drawn unlit in game (they glow); smoke stays see-through.
- In game (`src/render/propsView.ts`): placed from `MapDef.props` (start_base: a camp in the north-east forest, the tents facing the fire); their collision is added to the map obstacles (`propObstacle` in `data/maps.ts`). The campfire has no real light (cheap on phones): a flickering orange glow on the ground, stronger at night.

## Props: end-of-run reward crates (5 colors) [provisional until the user approves]

Files: `art/props/build_reward_crate.py` (builds everything), `reward_crate.blend`, `reward_crate_<r>.glb`; preview `art/props/previews/reward_crate_sheet.png`. Made only for the rewards of a finished run (user 2026-12-22), not for the store. The map's wooden crate (`ammo_crate`), plain (no straw, no text) and a bit chunkier, with colored edges: `common` gray, `uncommon` green, `epic` purple, `legendary` yellow, `mythic` red blending into orange (vertex colors). 1.09 x 0.62 x 0.47 m, 1,980 tris (mythic 2,364).

Same nodes, extras, rest pose (closed) and clips as the store chests below, with `reward_crate_` in the names: `chest_drop`, `chest_shake`, `chest_open`, `chest_close` are copied from `reward_chest.blend`, so `render/chestShowcase.ts` plays them as they are. The game only uses pictures of them so far (`src/ui/crateIcons/`, end screen): render them again if the model changes.

## Props: Reward Crate chests (4 rarities) [provisional until the user approves]

Files: `art/props/reward_chest.blend`, `reward_chest_common.glb`, `reward_chest_uncommon.glb`, `reward_chest_epic.glb`, `reward_chest_legendary.glb`; previews in `art/props/previews/` (`reward_chest_lineup.png`, `reward_chest_open.png`, `reward_chest_close.png`, `reward_chest_anims.gif`, `reward_chest_drop.gif`). Stylized low-poly chest for the store Reward Crate (DESIGN.md "Reward Crate").

- Chests have their **own 4 rarities**, not the weapon ones (`RARITIES` in `src/data/box.ts` has 5): `common` gray, `uncommon` green, `epic` purple, `legendary` gold. The four files share one mesh: only the body, gem and ribbon colors change (`Chest_Body_<r>`, `Chest_Gem_<r>`, `Chest_Ribbon_<r>`). The frame (gold pillars, gray bands, lock plate) is the same on all of them.
- ~0.86 × 0.58 × 0.61 m, 880 tris each. Origin on the ground, **front (lock) toward local +Z**.
- Nodes, with `<r>` = rarity: `reward_chest_<r>` (root; extras `rarity`, `clips`, `drop_impact_frame`, `light` = {color, suggested_intensity 4, suggested_distance 3}), `reward_chest_<r>_pivot` (shake/squash), `reward_chest_<r>_body`, `reward_chest_<r>_lid` (pivot on the back hinge), `reward_chest_<r>_light` (empty inside the chest: put the rarity-colored point light here when it opens).
- The exported rest pose is the **closed** chest.

| Clip | Frames (24 fps) | What |
|---|---|---|
| `chest_drop` | 0–24 | appears: falls straight down from ~3 m above, hits the ground on frame 8 (extras `drop_impact_frame`), squash, small hop, settles. For the store tab when a chest is tapped |
| `chest_shake` | 0–24 | wiggle + small hops, lid rattles (anticipation before opening) |
| `chest_open` | 0–30 | squash, lid opens ~105° with a bounce, stays open |
| `chest_close` | 0–18 | lid slams shut with a small squash |

Clips that don't move the pivot's position or rotation leave those channels out: play `chest_shake` to the end (it returns to rest) before `chest_open`.

## Props: giant dynamite bundle [provisional until the user approves]

Files: `art/props/dynamite_bundle.blend` / `.glb`, built by `art/props/build_dynamite_bundle.py`; previews in `art/props/previews/` (`dynamite_bundle.png`, `dynamite_bundle_explode.gif`, `dynamite_bundle_explode_sheet.png`). User request (2026-12-21) from a reference image. In the game: Bombernite's ult (`render/ultBombView.ts`; it leaves his hands small and grows in the air, fire drawn unlit).

- 7 red sticks, 2 gray bands, a hooked fuse. ~0.83 × 0.90 m wide, 0.96 m tall (1.33 m with the fuse), almost a character's height. Origin on the ground.
- One skinned mesh `DynamiteBundle` on `DynamiteRig` (72 bones), 10 flat materials, 12,968 tris (most of them the fire and smoke). The blast parts sit tiny inside the middle stick and the clip scales them up, so without an animation only the bundle shows.
- `DynamiteBundle_lit` (0–24, 1 s, loop): the spark at the tip of the fuse, no spark in the rest pose.
- `DynamiteBundle_explode` (0–72, 3 s, one-shot): the fuse burns down, the bundle throbs and swells, **blows up at frame 30 (1.25 s)** (damage goes there): flash, ground ring (radius 3.5 m), fire, flying sticks and bands, smoke. Fire about 2 m around the center. Nothing is left on the last frame.
