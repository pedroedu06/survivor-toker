# DESIGN.md — game memory

Source of truth for ideas and decisions. Every new idea goes here, with a status. Written to work in any tool or AI, with no dependence on a prior conversation.

Status: **[decided]** final · **[provisional]** guess until tested · **[idea]** still being developed · **[open]** not decided yet.

## Vision

- [decided] Mobile survivors-like with auto-shoot, CoD Zombies-style rounds, a weapon Mystery Box, and cards as upgrades. No battle royale.
- [decided] Android first, offline in v1. Fun first; monetization later.
- [decided] A functional, testable game first. Content and balancing come later, by playing.

## Visuals and camera

- [decided] 3D with a tilted top-down camera, Brawl Stars level: low-poly cartoon characters, flat colors, clear readability.
- [decided] Game logic stays **2D on the (x, z) plane**. Only rendering is 3D. This keeps the simulation simple and performance predictable.
- [provisional] Perspective camera tilted ~55-60°, following the player.
- [provisional] Simple shadows (blob/disc under the character, no shadow maps), few textures (color palette), `InstancedMesh` for hordes, simple animation (bob/squash) before skeletal animation.
- [provisional] Character size: height ~1.0-1.15, width ~0.85-1.0 (chunky, readable from above), collision radius ~0.45 (matches the visual width). Common zombies the same size or slightly smaller; special ones bigger (1.3-2.0) to be recognizable from afar.
- [decided] Blender models: 1 unit = 1 m, origin at the feet (center of the base), facing forward (+Z in Three.js after glTF export).
- [decided] **Base character template: "Trooper"** (`art/characters/trooper_base.blend` / `.glb`, previews in `art/previews/`). Every character, skin and enemy (zombies included) is built from this mold: big round egg head (~0.6 wide), small pear body, short tube arms and legs, round mitten hands, rounded boots, flat saturated colors. Face: oval black eyes with a highlight, slanted brows, thin arc mouth ("angry smile" for the soldier). Features are placed on the head surface (never sunk in). ~1.0 m tall, origin at the feet, facing -Y in Blender (+Z in Three.js). The current model is ~16.6k tris: decimate to ~5-6k before rigging/shipping.
- [decided] Weapons are separate models, **slightly more realistic** than the characters (still chunky and readable), origin at the grip, barrel forward, attached to a hand socket so a new weapon needs no new animation.
- [decided] Keep animation **simple**: one shared rig (14 bones + `weapon.R` socket) and one shared set of animations (`idle`, `run`, `shoot` aim pose, `hit` small knock back, `death` falls on the back, `melee` right-arm arc) for every character. Approved by the user for every character. Rich cartoon animation is out of scope until there is a dedicated artist. Full standard in `agents/MODELS.md`.
- [decided] Start with **placeholders** (colored capsules and cubes). Swap in real models later: CC0 packs (Kenney, Quaternius) or custom Blender models.
- Biggest project risk: 3D art and animation cost. Real models only come in once the game loop is already fun with placeholders.
- [provisional] Camera distance by screen size (`render/scene.ts`): **10** on phones (short side < 500 px), 11.5 on tablets, 13 on PC. The player reads ~30% bigger on a phone.

### Day and night

- [decided] **10 rounds of day, 10 rounds of night**, alternating: rounds 1-10 day, 11-20 night, 21-30 day, and so on.
- [decided] The switch happens **when a round ends**: the intermission after round 10 is already night, the one after round 20 is day again.
- [decided] Dusk and dawn are **fast**: [provisional] 3 s (`TRANSITION_SECONDS` in `data/dayNight.ts`).
- The rule is `isNight(round)` in `systems/dayNight.ts`: pure, derived from the round, so it is deterministic and gameplay can use it later.
- [decided] Visual only for now (`render/dayNight.ts`):
  - dark blue sky and fog, the sun turns into a bluish moon, darker ambient light;
  - a warm light carried by the player (lantern);
  - swarms of fireflies on fixed spots (open ground on the edge of bushes and trees, ~10 swarms at least 7 m apart, the same every run) plus 4 placed by hand near the base (`MapDef.fireflySpots`: south-west, north-east by the bush, east, west), each with a soft glow that lights a bit of the ground.
  - Colors and intensities are [provisional] (`DAY` / `NIGHT` in `data/dayNight.ts`).
- Lights for phones: the player light and the Mystery Box light are always in the scene and only change intensity (adding or removing a light would recompile the shaders).
- DEV panel: "Céu: auto / noite / dia" forces the look (visual only, not in the replay).
- [provisional] Camp in the north-east forest of start_base: two tents facing a campfire (decor with collision; the fire glows on the ground, more at night).
- The debug overlay shows the player position (`pos x z`): the user can read coordinates there to place things on the map.
- [idea] More for the night environment: the user will think of more things (e.g. glowing zombie eyes, torches on the base, stars).
- [idea] Night effects on gameplay (e.g. different or stronger zombies at night). Not decided.

### Mobile UI

The game launches on **phones first**, played in landscape. The UI is mobile-first; PC keeps working with the mouse and keyboard.

- [decided] **References**, adapted to this game:
  - **Brawl Stars:** floating move stick on the left. Fixed attack stick bottom right (tap = auto-aim, drag = manual aim) with the extra buttons around it. Health and ammo pips on the character. Shop cards where the price is the button.
  - **COD Mobile / Free Fire:** reload right next to the fire control, big touch targets, safe area.
  - **Survivor.io / Archero:** keep the center of the screen free; strong feedback (vibration, flashes, numbers popping).
  - **Clash Royale / COD shop:** tabs as icons in a side column (saves height in landscape), coins always at the top, a big close button.
- [decided] **Rules:**
  - touch targets >= 48 px;
  - left thumb moves, right thumb aims and does everything else;
  - nothing important outside the thumbs' reach; the center stays free;
  - corners respect the safe area (notch).
- [decided] **Scaling:** every UI size is `N * var(--u)`, with `--u = clamp(0.85px, 100vmin / 420, 1.35px)`. That is ~0.9 on a small phone, 1 on a normal one, up to 1.35 on tablets. Screens shorter than 380 px drop the extra info (top health/shield chips, hints).
- [decided] **Combat HUD:**
  - **Top:** round pill (round · time · zombies) with a small shield/health summary under it; pause and DEV on the left, coins on the right.
  - **Bottom right:** the **fixed aim stick**. Around it, the **action arc**:
    - **reload** (big, shows the rounds left, progress ring, pulses red when empty);
    - **AUTO** pill;
    - the **potions** you carry.
  - **Bottom center (slightly left):** the **weapon bar**, in the COD Mobile style. File: `ui/weaponBar.ts`.
    - One slanted slot per loadout slot: primary, secondary, melee.
    - Each slot has the white weapon silhouette and its magazine (`31 | ∞`, `∞` for melee).
    - The equipped slot is wide and lit (gold underline, name on top). The others are smaller and dim.
    - One touch switches (on pointerdown, so it works with a finger on a stick). A gold bar fills during the switch.
    - Yellow ammo when low, red when empty.
    - PC: **Q** = next weapon, the **mouse wheel** cycles.
  - **On the player:** shield + health bar over the head, ammo pips under the feet (a bar for magazines over 12, a filling bar while reloading). File: `ui/playerTag.ts`.
  - **Feedback:**
    - red flash on the screen edges when hit;
    - red pulse under 30% health;
    - short vibrations (hit, reload done, purchase, round cleared);
    - coins pop when they go up.
  - **On PC (mouse):** the touch sticks are hidden and the buttons show their key.
- [decided] **Intermission:** a card at the bottom, above the weapon bar (slightly left of center, clear of the action arc), with the round cleared, the reward, a big countdown and two big buttons: **Loja** and **Pular ▶**.
- [decided] **Shop: full screen.**
  - Tabs as a column on the left (Itens 🧪, Arma 🔫, Base 🧱).
  - Header with the tab name, the intermission time (red under 10 s), coins and a big ✕.
  - Content: one row of big cards that scrolls sideways.
  - The **price is the buy button**: grey when it can't be bought, a red price when you are short of coins, words for full / max / soon.
  - A purchase makes the card pop and vibrates.
- [decided] **Turret placement:** Cancelar and Confirmar at the two ends (under the thumbs), the sides in the middle. The action arc and the aim stick hide while choosing.
- [open] Custom HUD layout (move and resize buttons, left-handed mode, UI scale): in the settings, when they exist.

## Stack and commands

- [decided] Bun + Vite + TypeScript + **Three.js** + Capacitor (Android). (Replaces PixiJS from the initial 2D idea.)
- Always `bun`, `bun add`, `bunx`. Never npm.
- Code identifiers in English. Files and docs in English. The user chats in Portuguese.
- Tests with `bun test`. Typecheck before calling a phase done.

## Architecture

```
src/
  core/      pure simulation (no Three, no DOM)
  data/      weapons, cards, characters, enemies, difficulties, modes, crates, rarityTable
  systems/   movement, targeting, weapons, projectiles, collision, damage, spawn, roundDirector, box, cards
  render/    Three.js only draws the simulation state
  ui/        menus, HUD and cards in DOM/CSS
  meta/      save, wallet, skins, unlocks
  dev/       debug overlay, dev panel, run export
```

- [decided] `core/` imports neither Three nor DOM. Fixed timestep at 60 Hz. Seeded RNG (mulberry32). `Math.random` is forbidden in core.
- [decided] Record the run's input log (seed + inputs) for replay, bug reproduction, ranking validation and future co-op.
- [decided] Content and balancing live in `data/` (JSON/TS), never hardcoded in systems.
- [decided] Performance: object pooling, spatial hash for collision (circle vs circle, no physics engine), zero allocation inside the loop, DPR capped at 2.
- [provisional] Budget: ~150 MB RAM, ~120 active enemies, few draw calls, low triangle count per zombie. Measure on device.
- [decided] Menus and HUD in DOM/CSS. World in Three.
- [decided] Save in IndexedDB or Capacitor Preferences (not localStorage), with a `version` field and migrations.
- [decided] Separate the definition of a card/skin/character (data) from what the player owns (list of ids in the save).

## Gameplay

- [decided] Virtual joystick on the left (WASD/arrows on PC).
- [decided] **Auto-shoot with an on/off switch:** the **AUTO** button above the ammo counter, or **V** on PC. On = the gun fires by itself toward the aim (as before). Off = manual fire:
  - **mobile (Brawl Stars style):** dragging the right (aim) joystick aims and fires, releasing stops; a **quick tap** on it aims by itself at the nearest zombie and fires a **short burst** (~0.3 s on the rifle/SMG, 1 shot on the pistol, shotgun and sniper);
  - **PC:** aim with the mouse, **hold the left button** (or **space**) to fire. Clicks on buttons and panels never fire.
- [provisional] AUTO starts on. The choice lasts for the session ("play again" keeps it).
- [open] Default auto-shoot setting in the game settings (when they exist).
- [decided] The mobile layout was redesigned on branch `ui/celular`; see "Mobile UI" under "Visuals and camera".
- [decided] **Landscape on phones.** The Android app is locked to landscape (`sensorLandscape`); in a mobile browser the game asks to rotate and pauses while upright.
- [decided] PC shortcuts (`ui/hotkeys.ts`): **H** shop, **F** skip intermission, **R** reload, **V** auto-shoot on/off, **left mouse / space** fire (with AUTO off), **1/2/3** potions (health, speed, damage), **Esc/P** pause. Key hints show on the buttons only on devices with a mouse.
- [provisional] Manual aim, twin-stick, for testing: right virtual joystick aims on mobile, mouse aims on PC. Releasing the right stick keeps the last aim (fire: see the AUTO switch above). Movement does not change the aim. (Replaces "shoot where you move", which made fleeing shoot away from the horde and felt too hard.)
- [decided] Each weapon has a `targeting`; cards can improve/change it.
- [idea] Settings option to choose the aim mode: manual (twin-stick/mouse) or aim lock (`nearest`: auto-aim at the closest zombie). Details open.
- [decided] Each round has a time limit. Killing every zombie of the round ends it early. If the time runs out with zombies alive: **mission failed** (a "mission failed" screen with "Jogar de novo" and "Voltar ao lobby").
- [decided] Intermission between rounds with a **skip button**; when it ends, the next round starts. Round 1 starts right away. No zombies during the intermission.
- [decided] Zombies get stronger the further you go, so the player needs upgrades (weapon, cards).
- [provisional] Numbers (`data/rounds.ts`): time limit 5 min, intermission 1 min, count `6 + round * 2` (max 120 alive at once, the rest spawn as others die), HP `3 * 1.06^round`, speed constant for now, spawn interval `1.0 - 0.05 * round` s (min 0.25 s).
- [decided] Between rounds: use the box, sell cards, use the shop.
- [decided] Kills give **points** (spent on the Mystery Box) and **XP** (level up, pick 1 of 3 cards).

### Weapons and ammo

- [decided] Five weapons for now (`data/weapons.ts`, models in `art/weapons/`): **pistol**, **assault rifle**, **SMG**, **shotgun**, **sniper**. The run starts with the **pistol**. Getting new weapons: dev panel today; later unlocked in the lobby and from the Mystery Box (key from bosses, see "Mystery Box").
- [decided] **Loadout in the run:** 3 slots, **primary** (rifle, SMG, shotgun, sniper), **secondary** (pistol) and **melee** (knife, katana, axe). Switching is through the weapon bar (Mobile UI), Q or the mouse wheel.
  - The input command is `switchWeapon` (slot). It is in the input log as the 10th field of `c`, slot + 1; older v4 runs have none.
  - Each slot keeps its own magazine while holstered.
  - Switching cancels a reload or a swing in progress.
  - There is no firing for **0.35 s** [provisional] (`SWAP_TIME`).
  - Dev `weapon:<id>` puts the weapon in its slot and equips it.
- [provisional] Run loadout until the lobby exists: rifle + pistol + knife, starting on the pistol (`defaultLoadout`).
- [idea] **Tutorial** starts with the pistol only.
- [idea] **Loadout in the lobby:** outside the tutorial, the player picks the loadout (primary, secondary, melee) before the run.
- [idea] **Box (chest):** has **special and modified weapons**.
- [idea] **Weapon mods in the inventory:** mods are unlocked by **leveling up the weapon** (weapon XP/level). Details open: how a weapon gains XP, which mods exist, how this fits with "meta-progression is unlocks only".
- [decided] **Magazines + reload.** Each shot uses one round; an empty magazine stops the gun. Reload is **manual**: **R** on PC, a round button by the ammo counter on mobile. It takes the reload animation's time and always fills the magazine. You cannot shoot while reloading; you can reload while hidden.
- [decided] **Reserve ammo is infinite** for now.
- [idea] Having to restock ammo, e.g. ammo drops from zombies. Nothing decided.
- [decided] The gun only fires during an active round (not in the intermission), so no ammo is wasted between rounds.
- [decided] Character per weapon:
  - pistol: starting weapon, steady and weak;
  - rifle: medium/high fire rate, tight shots;
  - SMG: high fire rate, faster bullets that spread more;
  - shotgun: 3 explosive pellets in a fan, short range, clears crowds;
  - sniper: slow (bolt action), goes through zombies but **armor (knight) stops it** unless the shot pierces armor.
- [provisional] Numbers (tune by playing):

  | | Pistol | Rifle | SMG | Shotgun | Sniper |
  |---|---|---|---|---|---|
  | Magazine | 12 | 31 | 35 | 5 | 5 |
  | Shots/s | 4 | 8 | 12 | 1.1 | 1 |
  | Reload | 1.5 s | 1.83 s | 1.75 s | 2.67 s (5 shells + pump) | 2.17 s |
  | Damage | 1.2 | 1 | 0.7 | 3 pellets x 1.5 + blast 1 (r 1.2 m) | 5 |
  | Spread | +-3 deg | +-2 deg | +-7 deg | 20 deg fan +-1.5 deg | 0 |
  | Bullet speed / range | 24 / ~19 m | 28 / ~25 m | 34 / ~20 m | 22 / ~9 m | 45 / ~45 m |
  | Special | | | | blast hurts every zombie around the hit | pierces 2 zombies (hits up to 3) |

- [provisional] Sniper-only upgrades (Weapon tab): **pierce** +1 zombie per level (max 3), **armor-piercing round** (1 level: goes through knights). The shop only shows the upgrades that fit the equipped weapon.
- [decided] Animations: the character holds every weapon in a per-weapon aim pose and reacts to each shot (recoil). The shotgun pumps and the sniper works the bolt after each shot; the reload is synced with the weapon's moving parts. All of them are sped up by code to fit the fire rate / reload time (see `agents/MODELS.md`).

### Melee weapons (knife, katana, axe)

- [decided] A melee weapon is **equipped as the current weapon** (it replaces the gun; it is the melee slot of the loadout). The weapon model is in the hand, with its own guard pose (`hold_<id>`) and swing (`fire_<id>`). A **slash crescent** on the ground shows the cut.
- [decided] A swing hits **every zombie inside the arc** in front of the player (reach + opening per weapon), after a short delay that lines up with the swing's impact frame.
- [decided] **Knockback:** a zombie that survives the hit is pushed straight away from the player and is stunned while the push is strong (no chasing, no attacking). Armored zombies (knight) get half.
- [decided] No ammo, no reload: the reload button shows `∞`, no ammo pips over the player.
- [decided] With AUTO on it only swings when a zombie is in reach (never at the air). Manual: same trigger as guns (hold the mouse / space, or drag the aim stick; a tap aims at the nearest zombie).
- [provisional] Numbers (`data/weapons.ts`); the `damage` and `fireRate` upgrades apply:

  | | Knife | Katana | Axe |
  |---|---|---|---|
  | Swings/s | 2.5 | 1.6 | 0.9 |
  | Damage per zombie | 2 | 3.5 | 6 |
  | Reach (from the player's center) | 1.4 m | 1.9 m | 1.7 m |
  | Arc | 100 deg | 150 deg | 120 deg |
  | Knockback (start speed) | 3 m/s (~0.4 m) | 5 m/s (~0.7 m) | 9 m/s (~1.1 m) |
  | Hits after | 0.12 s | 0.18 s | 0.30 s |

### Player health

- [decided] 100 HP + 100 shield at the start. Damage hits the shield first; what is left over goes to HP.
- [decided] HP regenerates after a few seconds without taking damage. The shield **never** regenerates: it only comes back by buying it in the shop.
- [provisional] Regen starts 4 s after the last hit, at 20 HP/s up to max. Contact damage 10 per zombie touch, 0.5 s invulnerability after a hit (max 20 damage/s when surrounded). Default values for testing.
- [decided] HP at 0 = mission failed ("you died"), same screen as running out of time.
- [idea] Zombie types that hit harder, once the game has more body.

### Shop

- [decided] The shop is **in-run**: a **"Shop" button in every intermission** opens it. It does not pause the intermission timer.
- [decided] Paid with **in-run coins** ("moedas" in the UI), shown with a coin icon in the HUD. They only exist inside the run.
- [decided] Coins are paid **when a round is cleared**, based on **how many zombies were killed** and **which round** it is: little early on, much more in high rounds.
- [provisional] Formula (`data/economy.ts`): kills in the round × `round(3 * (1 + 0.1 * (round - 1)))`. Round 1 ≈ 24, round 10 ≈ 156, round 100 ≈ 6800.
- [decided] Catalog (`data/shop.ts`):
  - **Shield**: refills the shield right away.
  - **Health potion** and **speed potion**: stored in the inventory (max 3 each) and used **during a wave** with on-screen buttons (in the intermission HP already regenerates).
  - **Melee weapons** (katana, knife, axe): listed as "coming soon" until the models exist.
  - **Base** tab (maps with a base): wall upgrades/repairs per side and turrets, see "Base" below.
  - **Damage potion**: stored like the others, used during a wave.
- [provisional] Prices/effects: shield 20 (full refill), health potion 15 (+50 HP), speed potion 15 (+40% speed for 10 s), damage potion 20 (+50% damage for 10 s).
- [decided] The shop has three tabs: **Items**, **Weapon** and **Base** (only on maps with a base). The Weapon tab sells upgrades for the **equipped weapon** (later also the one picked up from the Mystery Box). Upgrades are tracked **per weapon**: a new weapon starts at level 0.
- [provisional] Upgrades (`data/upgrades.ts`): damage +25% per level and fire rate +15% per level, max level 5, price 30 x 1.6^level (30, 48, 77, 123, 197). They stack with the damage potion.
- [idea] Aimed consumables for the shop: a **missile** you point at a spot to wipe out a horde, a **bomb** you aim and throw, etc. Bought in the intermission, used during the wave (like potions), with an aim/target gesture. Details open (area, damage, price, how to aim on mobile).
- [idea] Later: **training ("estudo") for the character** (valid for the run, so it does not break "meta-progression is unlocks only"); more weapon upgrades (range, projectile speed, magazine size).
- [open] Whether in-run coins replace the "points" spent on the Mystery Box; how the shop combines with cards.

### Mystery Box (in-run)

- [decided] Opened with a **key**. Specific bosses drop keys (a boss fight every 10 or 15 rounds [open]); bosses are not in the game yet.
  - [provisional] Until then keys are unlimited (`BOX_INFINITE_KEYS` in `data/box.ts`).
- [decided] The box has **special weapons** from a **daily pool**: always **10 weapons**, a new pool every day (UTC day).
  - Until special weapons exist, the pool uses the default weapons.
  - The pool is fixed for a run: the run's day is in the input log (`day`), so a replay uses its own pool.
- [decided] Only in the **intermission**. The player walks to the box (start_base: inside the base against the north wall) and a round gold "Abrir" button shows in the action arc next to AUTO, on the potions' spot (potions only show during a round). E on PC. The keys count sits next to the coins (top right).
- [decided] **Roulette on the HUD:** a strip of weapon cards in their rarity colors under a fixed center line; it spins fast, slows down and stops on the prize. The 3D crate plays `crate_roulette` together with it.
  - The prize is decided when the box opens (sim RNG).
  - The roll takes **4.58 s** (the clip length). It follows the sim timer, so it pauses with the game and finishes even if the next round starts.
- [decided] The prize goes **automatically** to its loadout slot (primary / secondary / melee) and is equipped.
- [provisional] Test rarities: common, rare, epic, legendary, mythic.
  - Roll weights 45 / 28 / 16 / 8 / 3. A rarity is rolled first, then an entry of it with equal chance.
  - The daily pool always has 3 common, 3 rare, 2 epic, 1 legendary and 1 mythic, with no repeated weapon within a rarity.
  - Rarity is **color and chance only** for now: the weapons keep their default stats. [open] Stats per rarity when special weapons exist.
  - The weapon bar shows a box weapon in its rarity color.
- Dev commands: `keys:N`, `box:<weapon>:<rarity>`, and `endRound` (also the "Fim da rodada" button in the DEV panel) to reach the intermission fast.
- [superseded] Costs points, appears at a random spot on the map, "teddy bear" moves it; replaced by the key + daily pool above.
- [superseded] The player carries 2 weapons; now the loadout has 3 slots and the prize replaces the weapon in its slot.
- The end-of-run reward is called a **Reward Crate**, to avoid confusion.

## Characters

Overall status: [idea] in development. More characters to come.

- **Soldier:** better with rifles and machine guns. +5% fire rate with those weapons. [provisional, 5% is small; tune by playing]
- **Huntress:** better with shotguns. Deals extra damage to some enemy type that appears. [open: which enemy type]
- **Ninja:** better with melee weapons. [open: exact bonus]

Design notes (suggestions, not decided yet):

- A character's bonus uses the same `Effect` system with `requiresTag` as cards.
- Each character gets a starting weapon of their type, and a higher weight (~1.5x) in the Mystery Box roll for their type, so the random box doesn't punish specialists.
- Melee weapons need a new weapon type (automatic area attack or short strike on the nearest enemy). Extra scope: comes after the Mystery Box.
- Characters are **unlocks** (e.g. defeat a boss in Story, Reward Crate), never purchased power.
- v1: only 1 character.

```ts
type Character = {
  id: string
  startingWeapon: string
  passives: Effect[] // e.g. { stat: 'fireRate', op: 'increased', value: 0.05, requiresTag: 'rifle' }
}
```

## Cards and build

- [decided] 5 slots. Unique cards: the same card never takes two slots.
- [decided] If the same card drops again, it goes up one tier instead of taking another slot. A card at max tier no longer shows up in offers.
- [decided] Tiers: `common`, `rare`, `epic`, `legendary`, `mystic`. Mystic does not upgrade by duplicates: it only drops by roll.
- [decided] Selling a card gives points for the Mystery Box.
- [decided] Cards have tags (`fire`, `pierce`, `crit`, `shotgun`, ...). Effects can require a tag (`requiresTag`). Combos between cards and weapons are the heart of the game; broken builds are desired, within the caps.
- [decided] `increased` adds with other `increased`; `more` multiplies (careful: it creates the broken builds).
- [decided] Cap per stat (e.g. `fireRate` max 3x base) with diminishing returns. Higher cap in Infinity.
- [decided] Special effects via events: `onKill`, `onCrit`, `onHit`. Recompute stats only when the build changes.

```ts
type Tier = 'common' | 'rare' | 'epic' | 'legendary' | 'mystic'
type Effect = {
  stat: string
  op: 'add' | 'increased' | 'more'
  value: number
  requiresTag?: string
}
type Card = {
  id: string
  tags: string[]
  tiers: Partial<Record<Tier, Effect[]>>
}
type Build = Map<string, Tier> // cardId -> tier
```

## Rarity and difficulty

Everything in `data/difficulties.ts`. [provisional] All numbers are guesses until the game runs.

- [provisional] Chances are **per offer** (probability that the 3-card offer includes a card of that rarity), not per slot. Per slot would give ~39% mystic per level up at 15%.
- Rarity also rises with the round: a ramp up to round 100, and after 100 it grows a little every 50 rounds (e.g. +0.03 to +0.05), with a high max cap (e.g. 0.6).
- The round where the ramp ends can differ per difficulty.

```ts
const difficulties = {
  easy:     { epic: 0.30, legendary: 0,    mystic: 0,    enemyGrowth: 1.05 },
  medium:   { epic: 0.30, legendary: 0.10, mystic: 0,    enemyGrowth: 1.06 },
  hard:     { epic: 0.30, legendary: 0.20, mystic: 0.05, enemyGrowth: 1.07 },
  veryHard: { epic: 0.30, legendary: 0.40, mystic: 0.15, enemyGrowth: 1.09 },
}

function rarityChance(round: number, cap: number, d: Difficulty): number {
  const ramp = Math.min(1, round / 100)
  const extra = Math.floor(Math.max(0, round - 100) / 50) * d.extraPer50
  return Math.min(d.maxChance, cap * ramp + extra)
}
```

Enemies:

```ts
const count = Math.min(MAX_ON_SCREEN, 6 + round * 2) // scaling goes into HP, not quantity
const hp = baseHp * enemyGrowth ** round
```

- Higher difficulty gives better cards, but enemies grow faster (otherwise "very hard" becomes the easiest).
- Soften growth after some round, otherwise a wall appears around round 150-300.
- [open] How far should a very good player get on each difficulty? This defines the curve.
- Large numbers use compact notation.
- Infinity ranking is separate per difficulty.
- Whoever reaches round 1000 deserves it: prestige reward (exclusive skin/title), no power.

## Maps

- [decided] **5 maps at launch.** Each map is data (`data/maps.ts`): size and its own **zombie spawn points**.
- [decided] Zombies no longer spawn in a ring around the player: they come out of the map's spawn points and then chase the player (unchanged).
- [decided] Test map (`testArena`): 4 spawn points at the cardinal directions (north, south, east, west), toward the edges but not at the walls.
- [decided] Each round randomly picks which spawn points are **active**: few early, more in high rounds. Every zombie of the round comes out of one of the active points.
- [decided] A zombie can spawn right next to the player (like the windows in CoD Zombies): standing near a spawn point is the player's risk.
- [decided] **Arc arrows** on the ground around the player point to the active spawn points during a round. Spawn points are marked on the ground ("portals") while testing; the final game has no marker.
- [provisional] Test map numbers: arena 60x60, points 25 units from the center (walls at 30), zombies spawn within 2.5 units of the point; active points = `min(points, 1 + floor((round - 1) / 4))` (1 in rounds 1-4, 2 in 5-8, 3 in 9-12, all 4 from 13).
- [decided] Maps are built in Blender following `MAPS.md` (1 u = 1 m, north = +Y, `spawn_*` / `player_start` empties, `col_*` collision shapes, `.glb`).
- [decided] **Starting map `start_base`** (approved): grass field, central wooden base (8 walls + 4 corner doors, wall/door tiers wood → wood+metal → metal → titanium, 4 wooden turret blocks; the map **starts with no turrets**, they are added later on the blocks; no roof), 4 tree groves at the corners plus scattered trees and bushes, all with wind and no collision (player can hide under them). Spawns unchanged. Details in `MAPS.md`.
- [decided] `start_base` is the **Forest** map of the final game (4 more maps to come). It is the map the game plays today (`MAP` in `main.ts`); `testArena` stays for tests.
- [decided] Blender maps become simulation data with `bun run import-map <id>` (`data/maps/<id>.gen.ts`: spawns, obstacles, base slots, turret slots, hiding grid). A test fails if the `.glb` changed and the import was not re-run. The game renders the `.glb` itself.
- [decided] Zombie pathfinding: flow field (Dijkstra on a 0.5 m grid) toward the player, recomputed when the player changes cell (max ~6/s) or a base piece breaks/is rebuilt. Close zombies with a clear line walk straight at the player. Crossing an intact wall/door has a high cost, so zombies go **around** the base when they can and only **break in** when the player is shut inside (each zombie goes to the cheapest piece).
- [provisional] Look: Lambert materials with +15% saturation, bright sky, hemisphere light + warm sun with one 1024 shadow map following the player (can be turned off if a phone drops below 60 fps), neutral tone mapping.
- [decided] Scenery **outside** the play area (render only, `render/scenery.ts`): a grass skirt under the map so the ground never ends, a forest ring with hills and rocks (32-46 m), and low-poly snowy mountains far out (62-80 m). Simple, instanced, fixed seed.
- [open] The other 4 maps: layout, theme, models. Map selection.

### Base (walls, doors, turrets)

- [decided] The base has **4 walls**, one per side (N/E/S/W). Each wall = 2 wall sections + the turret block in the middle. The 4 corner **doors belong to the north and south walls** (NW/NE → north, SW/SE → south).
- [decided] **Upgrades are bought per side** (both sections and that side's doors go up together): wood → wood + iron → full metal → titanium. **Life is per piece**: each section/door breaks on its own and opens only that hole. The shop also **repairs** a side (rebuilds broken pieces).
- [decided] Pieces show 4 damage phases (prefab meshes `_d1.._d4`); d4 = destroyed (walkable rubble). Breaking a bit more throws debris + dust and shakes the piece.
- [decided] **Doors** open when the player is near and **only the player** passes. Zombies always collide with an intact door: they have to break it (or a wall).
- [decided] **Turrets**: the map starts with none. Buying one in the shop shows a **ghost preview on every free turret block**; the player picks the side (N/L/S/O) and confirms. One turret per side. It turns to the nearest zombie in range and shoots (no animation yet).
- [provisional] Shots (player and turrets) fly **over** the walls, so the base can be defended from inside (like CoD windows).
- [provisional] Numbers (`data/base.ts`, `data/turrets.ts`, `data/enemies.ts`): life per piece 150 / 300 / 600 / 1000 by tier, upgrade 80 / 180 / 400 coins, repair 0.1 coin per missing life point, phases at 80 / 55 / 30 % life, doors open within 2 m, zombie wall damage 10/s each. Turret 200 coins, range 9 m, 2 shots/s, damage 1, turns 360°/s. **Wall life is still to be defined by the user after playing.**

### Hiding (bushes)

- [decided] Trees and bushes have **no collision**. Only **bushes** hide the player (cells from the `bushes` footprint, `hideGrid`); trees do **not** hide (changed by the user).
- [decided] While hidden: the screen edges blur (green tint, center sharp), **the gun stops firing** (shooting would give you away), zombies **lose track**: each one stands still or wanders slowly around. The round timer keeps running.
- [decided] A zombie bumping into the hidden player **finds** them; they stay found until they leave the cover. Leaving the cover: every zombie hunts again.
- [decided] Canopies and bushes get a dithered hole around the player so they stay visible under/inside them.

## Lobby

Mobile-first landscape initial screen before entering a match, brought forward at the user's request.

- [decided] **References:** Brawl Stars for layout position, proportions and density only (side columns of compact icon + label buttons, free center for the character, large play button bottom right); Fortnite ONLY for the flat circular platform under the center character (no glow, no lights, no copied UI/art/names/icons).
- [decided] **Isolation:** the lobby is DOM/CSS UI plus its own lightweight Three.js scene. Nothing in the lobby touches `core/` or `InputState`.
- [provisional] **Colors:** CSS variables defined in one place (`--lobby-bg: #8FD3FF`, `--lobby-play: #FFD23F`, `--lobby-btn: #9AA3AD`) for easy customization later. Flat saturated style, no textures, matching the rest of the game.
- [decided] **Icons:** original simple inline SVGs centralized in one file (`ui/lobby/icons.ts`). UI copy in Portuguese; code, files and identifiers in English.
- [decided] **Mobile-first layout rules:** touch targets >= 48 px, sizes in `N * var(--u)`, safe area respected (notch), thumbs reach buttons while the center stays clear; when height is tight, reduce spacing first (never touch targets below 48 px); screens with height < 380 px drop column button labels and show icons only. Works with mouse on PC.
- [decided] **Left column (top to bottom):**
  1. Editable player name (tap to type, max ~16 chars, default `"Jogador"`); [idea] emblems and profile data come later.
  2. Loja → placeholder (`"Em construção"`; future Reward Crates and cosmetic skins).
  3. Personagens → placeholder (`"Em construção"`; Soldier only for now).
  4. Arsenal → placeholder (`"Em construção"`; future primary/secondary/melee loadout and weapon mods).
- [decided] **Center:**
  - 3D Soldier (`trooper_base_game.glb`) reusing `render/characters.ts` and `render/weapons.ts` with zero duplicated loading/animation code and no changes to template proportions, bones or animation names (`MODELS.md`).
  - Animations: uses the Trooper's dedicated full-body lobby clips with the assault rifle in `weaponR`: `lobby_idle` base loop plus periodic one-shots (`lobby_scan` with left-eye wink and `lobby_rifle_up`) every 6–10 s, preserving the clips' authored blinks and expressions (no projectile, muzzle flash or sound). Falls back to generic `idle` + code blink if lobby clips are missing.
  - Dedicated perspective camera (not the 55° game camera), slightly above character height, 3/4 facing the camera, centered between both columns. Lightweight lighting: `HemisphereLight` + one general `DirectionalLight`, blob shadow, DPR <= 2.
  - Low circular platform under the feet: wide dark-grey outer rim + slightly lighter flat inner disc, flat Lambert colors only — **strictly no glow, no emissive material, no light beam/cone, no point/spot light**.
  - [provisional] Platform dimensions derived dynamically from measuring the loaded Trooper's bounding box (`LOBBY_PLATFORM` constants): diameter ≈ 1.5× character max width, height ≈ 0.1× character height, outer rim ≈ 20% of radius. Character feet origin sits centered on the top face.
  - Two grey circular `"+"` buttons flanking the character (visually disabled, tap shows `"Em breve"`): preparation for future multiplayer, no networking logic.
- [decided] **Right column:**
  - Top row: persistent wallet coins (`walletCoins`), online friends count (`0`, placeholder) and settings gear (`"Em construção"`).
  - Stacked equal-width, right-aligned placeholders (`"Em construção"`): Amigos, Ranking, Chat.
  - Mode selector button (current mode icon + name) opening the mode list (`data/modes.ts`).
  - Bottom-right thumb corner: large yellow **JOGAR** button (biggest button on screen).
- [provisional] **Modes (`data/modes.ts`):** Story, Rush (100 rounds) and Infinity. Only Infinity (current endless rounds on `start_base`) is selectable for now; Story and Rush show locked with `"Em breve"`. No difficulty selector yet.
- [decided] **Wallet coins (`walletCoins`):** persistent meta currency saved in `meta/` (IndexedDB, versioned with migration, never `localStorage`), separate from in-run `world.coins`. Starts at 0 with no earn rule yet.
- [open] Whether the UI will visually differentiate persistent `walletCoins` from in-run coins.
- [decided] **Play flow & lifecycle:** **JOGAR** stops the lobby loop, disposes the lobby scene's geometries, materials, textures and skeleton resources, shows a loading screen with real asset progress (map `.glb` via `render/mapAssets.ts` and models), and starts the existing match flow (`start_base`, Soldier, `defaultLoadout`, `seed`/`day` in the input log, `resetWorld`). Returning from the mission-failed screen ("Voltar ao lobby") recreates the lobby cleanly without leaking memory or state. Pause menu stays unchanged for now.
- [open] Final loading screen visual design (placeholder uses `--lobby-bg`, `"Carregando…"` and a real progress bar).

## Modes and rewards

- **Story:** missions and bosses. Defeating a boss gives their skin + a special card. Also coins and crates, same idea as Rush with its own rewards.
- **Rush (100 rounds):** coins + a store Reward Crate, the best one at ~1% chance (provisional). Suggestion: crate tier depends on the result (difficulty, round reached), and the 1% applies only to the rarest item inside it. [open: in-run rarity table in Rush; suggestion: fixed, up to `legendary`]
- **Infinity:** difficulty choice, the rarity ramp above, ranking per difficulty. The Reward Crate gets more special the further you go.

### Reward Crate (store)

- [decided] Defines what the player **unlocks**: cards, weapons, skins, characters. Meta-progression is unlocks only, never permanent power.
- [decided] A duplicate of something the player already owns becomes coins.
- [idea] Pity: after N crates without a rare item, the next one is guaranteed.
- [idea] Show the odds on the crate.
- v1: no real money, only in-game coins.

## Future (outside v1)

- [idea] Co-op with friends: Go server + WebSocket.
- [idea] Ranking of who got furthest, validated by replay (seed + inputs).
- [decided] Skins are cosmetic only. Paid cards with power in the future: try to keep it as level as possible between buyers and non-buyers.
- [idea] Marketplace, if it exists, cosmetics only. Cards exist only inside the run; they are not items the player owns.
- Crates paid with real money have their own rules (including in Brazil). Check before any monetization.

## Testing and debug tools (part of the game from the start)

- [decided] `?debug=1` turns on an overlay: FPS (avg/min), sim and render ms, draw calls, triangles, entities, round, HP/shield/coins.
- [decided] **Dev panel** (`?debug=1`, "DEV" button): jump to round N, kill all, spawn zombies, god mode, heal, coins, potions, game speed (0.5x/1x/2x/5x), bot that plays by itself, performance test, copy/paste run, **equip a weapon** (pistol, rifle, SMG, shotgun, sniper, knife, katana, axe), **end the round**, **infinite time** ("Tempo: parado", `freeze:1`: the round and intermission clocks stop, the game keeps running; in the run like any dev command), sky day/night. The overlay also shows the player position (`pos x z`) to place things on the map. Later: give card X at tier Y.
- [decided] **Everything that changes the game goes through the input** (`InputState`), dev commands included (`systems/dev.ts`). So the input log is the whole run and replays are exact.
- [decided] **"Copy run"** (pause menu for everyone, dev panel in debug): copies a short summary + seed + input log (only changes, quantized) + build + checksum + invariant problems + recent JS errors. Pasting it in a chat reproduces the run: `bun run replay run.txt` (headless) or "Paste run" in the dev panel (in the browser).
- [decided] **Bug hunting:** invariants (`core/invariants.ts`) checked every 30 ticks in debug (red toast + included in the run), JS error capture, and a headless soak test (`bun run soak`: bot + random commands, invariants every step, failing runs saved to `runs/`).
- [decided] **Performance test** (dev panel): god + bot + a 120-zombie horde for 30 s, reports avg/min/1%-low FPS, sim/render ms and draw calls. Target: 60 fps with ~100 zombies on a mid-range phone.
- [decided] **Pause**: ⏸ button, Esc/P on PC, automatic when the app goes to the background. Menu: continue, restart, copy run.

## How to test

1. **Browser in mobile mode** (`bun run dev`, DevTools device emulation): fast iteration on logic and visuals.
2. **Real phone over USB** (`bunx cap run android`, USB debugging on): the test that counts for performance.
3. **Android Studio emulator** (AVD): good for screen sizes and app flow. Does not represent real WebGL performance; don't use it to decide if the game is light enough.

After changing code: `bun run build` and `bunx cap sync android`.

When reporting a problem: say what was expected, what happened, and use "copy run" (pause menu). Long runs give a long text (tens to hundreds of KB): saving it to a file and sharing the file also works.

## Open decisions

- Game name, exact art style, theme/universe.
- Initial list of weapons, cards and enemies.
- Character details (bonuses, the huntress's enemy type, melee weapon).
- Enemy curve after round ~100.
- In-run rarity in Rush.
- Chances per offer vs per slot (assumed: per offer).

- Aim mode in settings: manual vs aim lock as the default; manual fire button or not.
- Shop: melee behavior, training (see "Shop"). Wall life and base prices after the user plays (see "Base").

## Planned phases

1. **Milestone 1 (functional game):** 3D scene with tilted top-down camera, player (capsule) with virtual joystick, auto-shoot, zombies (placeholders) coming from off-screen, health and damage, death and restart. Debug overlay and dev panel. Running in the browser in mobile mode and on phone/emulator. No menus, no cards. Criteria: 60 fps with ~100 zombies on a mid-range phone, `core/` testable with `bun test`.
2. Rounds and spawn director. (Done ahead of the rest of Milestone 1.)
2.5. **Shop** (after player health): weapon upgrades, potions for the waves, character training. See "Shop" under Gameplay.
3. Cards and modifiers (5 slots, tiers, level up).
4. Mystery Box and 2 weapon slots.
5. Characters.
6. Modes (Story, Rush, Infinity) and difficulties.
7. Meta: save, store, Reward Crates, skins.
8. Real 3D models and visual polish.
