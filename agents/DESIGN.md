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

### Weather

- [provisional] **Rain** (user, 2026-12-09): only on **boss rounds** (every 10), with a **20% chance** (`RAIN.chance` in `data/weather.ts`). Rain is when the **Mage** boss will come (to be implemented next): a rainy boss round will bring the Mage. Rule `isRaining(seed, round, bossEvery)` in `systems/weather.ts`: pure (hash of seed and round, no RNG draw), so replays do not change.
- [provisional] Look (`render/dayNight.ts`, visual only): simple falling streaks (one draw call) around the player; by day the sky turns **overcast gray**, at night it gets **a little darker**, not much (`RAIN_DAY` / `RAIN_NIGHT`). Fades in/out in ~2.5 s.
- DEV panel: "Chuva: auto / sim / não" forces the look (visual only, not in the replay).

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
- [provisional] Wall lanterns in start_base: one on the inner face of each turret block (they never break), ~1 m up, facing into the base. No real light: a warm glow on the ground in front of each, only at night, so the base is not so dark.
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

### Lobby

The first screen, before a run (Lobby 1.0, brought forward at the user's request). Landscape, phones first, Brawl Stars-like layout (position, proportion and density only; no icons, names or art from other games). Files: `ui/lobby/` (DOM/CSS), `render/lobbyScene.ts` (its own Three.js scene), `main.ts` (switches lobby ↔ run).

- [decided] **Not part of the simulation:** the lobby never touches `core/` or `InputState`. A run started from it is the same run as before (`start_base`, the soldier, seed and `day` in the input log, `resetWorld`); its loadout is the one equipped in the Arsenal, which falls back to `defaultLoadout` (see "Arsenal").
- [decided] **Style:** flat, saturated, no textures. Light blue background; JOGAR and every other button yellow with white icons (changed from grey at the user's request, for a livelier lobby). The "+" party slots are see-through squares with a white "+". Colors in CSS variables in one place: `--lobby-bg`, `--lobby-play`, `--lobby-btn` [provisional: #8FD3FF, #FFD23F, #FFD23F]. Icons are our own simple inline SVGs, all in `ui/lobby/icons.ts`.
- [decided] **Mobile rules:** targets >= 48 px; sizes in `N * var(--u)`; safe area; the center stays free. Side-column buttons are compact (icon with a small label under it). When height is short, gaps shrink first, never a target under 48 px. Under 380 px of height the labels go away (icons only). Works with the mouse on PC.
- [decided] **Left column** (top to bottom): **player name** (tap to type, up to 16 characters, default "Jogador"; emblems and other profile data later), **Loja**, **Personagens**, **Arsenal**.
- [decided] **Center:** the soldier in 3D on a low round **platform** (dark wider outer rim, flat slightly lighter inner disc, flat greys).
  - **No platform light:** no glow, no emissive material, no light ring, no beam or cone from above, no own point/spot light.
  - [provisional] The platform is derived from the **measured** character (bounding box of the loaded Trooper), never a fixed size: diameter ≈ 1.5 × the character's max width, height ≈ 0.1 × its height, rim ≈ 20% of the radius (`LOBBY_PLATFORM` in `data/lobby.ts`). The feet (model origin) are centered on its top.
  - A grey **"+"** button on each side of the character, disabled, shows "Em breve": room for the future multiplayer party (no network logic).
- [decided] **Character in the lobby:** the same Trooper `.glb`, weapon socket and face code as the run (`render/characters.ts`, `createLobbyCharacterView`), playing the **lobby clips the user made in the template**: the assault rifle in `weaponR`, `lobby_idle` in a loop and, every 6-10 s, a one-shot (`lobby_rifle_up` = rifle up on the shoulder, `lobby_scan` = looks around with a wink), taking turns, then back to the loop (`LOBBY_ANIMATION` in `data/lobby.ts`). Blink in code during the loop (every 2-5 s); the one-shots play their own face. No shot, flash or sound. New animations go into the template first (see `MODELS.md`).
- [decided] **Lobby camera:** its own perspective camera (not the 55° game camera), almost at the character's height (slightly from above), the character in 3/4 toward it, centered between the two columns. Light scene: hemisphere + one directional light, blob shadow, DPR <= 2.
- [decided] **Right side:** top row with the **wallet coins**, **wallet gems**, **friends online** (count 0, placeholder) and **settings** gear (placeholder). Under it, one column of same-width buttons aligned right: **Amigos**, **Ranking**, **Chat** (placeholders). Then the **mode selector** (icon + "mode · difficulty", e.g. "Infinito · Médio"; opens the mode screen) and, in the thumb corner, **JOGAR**, the biggest button.
- [decided] **Placeholders:** Amigos, Ranking, Chat, settings → "Em construção". "+" buttons, locked modes → "Em breve". No logic behind them. **Arsenal is no longer a placeholder** (brought forward at the user's request; see "Arsenal" below). **Loja is no longer a placeholder** either (see "Store" below). **Personagens is no longer a placeholder** either (see "Characters" below).
- [decided] **Wallet:** the top pills are the **persistent wallet** (`meta/wallet.ts`, `walletCoins` on the left and `walletGems` on the right, save **v5**), using the cropped PNG art in `src/ui/currencyIcons/` (`coin.png` and `gem.png` via `src/ui/currency.ts`) across the lobby, Store and Arsenal. They are distinct from the **run coins** (`world.coins`, which only exist inside a run). [decided 2026-12-06] The in-run `.coin-icon` (HUD, shop, turret placement) now shows the same `coin.png`: the standard PNGs are used for every price in the game. Both start at 0 and are earned from the run's crate (see "End of run").
- [provisional] **Modes** (`data/modes.ts`): Story, Rush (100 rounds) and Infinity. Today the game only has endless rounds on `start_base`, which is Infinity without the difficulty choice, so only **Infinito** can be picked (selected by default). Story and Rush show locked ("Em breve").
- [decided] **Mode screen** (user 2026-12-16, `ui/lobby/modeSelect.ts`): full screen over the lobby. Left: the 3 modes as square tiles with icons (locked ones toast "Em breve"). Center top: the maps, 5 cards (5 maps at launch): **Floresta** (top-down picture `ui/maps/forest.jpg`, = `start_base`), **Gelo** (`ui/maps/snow.jpg`, = `snow_base`) and 3 locked "???". Below: the difficulty, **Fácil / Médio / Difícil / Ultra difícil** (default Médio), and on its right **SELECIONAR**, which saves mode + map + difficulty (save v8: `mode`, `menuMap`, `difficulty`) and goes back to the lobby, where JOGAR starts. Back / Esc leave without saving.
- [provisional] **Difficulty** (user 2026-12-16, `data/difficulty.ts`, tune by playing): each difficulty swaps the run's round rules (`world.roundsDef`, set by `setDifficulty` at run start; logged in the run log v8 and the checksum, so replays keep it; logs without one replay with today's `rounds`).

  | | Fácil | Médio | Difícil | Ultra difícil |
  |---|---|---|---|---|
  | Zombies per round (base + per round) | 4 + 1 | 7 + 2 | 8 + 2.5 | 12 + 4 |
  | Round 10 total | 14 | 27 | 33 | 52 |
  | Zombie HP (× today) | 0.7 | 1.1 | 1.3 | 1.8 |
  | HP growth per round | 1.05 | 1.06 | 1.06 | 1.075 |
  | Spawn interval (start → min, s) | 1.3 → 0.35 | 1.0 → 0.25 | 0.85 → 0.2 | 0.7 → 0.15 |
  | Armored zombies from round | 15 | 10 | 5 | 1 |
  | Armored share (start → max) | 8% → 30% | 10% → 50% | 12% → 55% | 15% → 60% |
  | Zombie contact damage (today 10) | 3 | 10 | 12 | 15 |
  | Boss HP / boss attack damage | ×0.7 / ×0.6 | ×1 / ×1 | ×1.4 / ×1.3 | ×2 / ×1.6 |

  Ultra is hardcore on purpose (best rewards): it keeps the steep 1.075 curve and is being balanced by playing with the dev ally bots (user 2026-12-17). The others: HP growth stays at today's rate on purpose: a steeper curve compounds (1.075/round = ~16× today's HP at round 30) and weapons and cards do not keep up, so the difficulty is a flat multiplier. The 50-alive cap holds on every difficulty (Ultra passes it from round 10 and refills as zombies die). Boss rounds (every 10) and the 300 s round time do not change. Médio is a bit harder than the pre-difficulty game (which stays as `rounds` for tests and old logs).
- [provisional] **Dev ally bots** (user 2026-12-17, `data/bots.ts`, `systems/bots.ts`, `render/botsView.ts`): stand-ins for co-op players to balance the difficulties (Ultra above all). A squad is 4 players, so **up to 3 bots**. Picked in the **lobby** with `?debug=1` (purple "DEV · Bots" − / + at the top, 0-3, in memory, not saved); each run start sends the dev command `bots:N` at tick 0, so the run log replays them. Bot 1 Soldado + fuzil, 2 Ninja + escopeta, 3 Cowboy + SMG (base weapon stats, no cards or levels). They **roam on their own**: a random spot up to 10 m from the player, a new one every 3-6 s (seeded RNG), at 80% of the player's speed; past 20 m they reappear next to the player. They shoot the nearest zombie in their weapon's range and reload on their own. **Immortal**, but regular zombies closer to a bot than to the player (within 8 m) go for it and play their attack on it (no damage); bosses keep going for the player. Each bot adds **+50% zombies** to a round (3 bots = 2.5x); the 50-alive cap and the 256-projectile pool do not change. Their kills count for the team (kills, coins) like the turrets'.
- [decided] **JOGAR:** a loading screen, then the run starts through the existing flow. [open] Final loading screen design; for now a placeholder: lobby background, "Carregando…" and a real progress bar (map and model `.glb` downloads).
- [decided] **Lobby ↔ run:** entering a run stops the lobby loop and disposes its scene (geometries, materials, textures, its renderer and canvas). Going back rebuilds it. Nothing may leak (memory or state). The run's renderer is created on the first JOGAR and kept, hidden, while in the lobby.
- [decided] **Back to the lobby:** the mission failed screen (died or time up) has **"Voltar ao lobby"** next to "Jogar de novo", and the pause menu has **"Voltar ao lobby"** too (leaves the run; the next JOGAR starts a new one).
- [decided] **Saving:** `meta/` keeps `playerName`, `walletCoins` and the **equipped loadout** in **IndexedDB** (works in the browser and in the Capacitor WebView; never localStorage). The save has a `version` field and a migration step (`meta/save.ts`); the loadout arrived in save **v2**.
- Out of scope in 1.0: working shop and characters, friends, ranking, chat, settings, multiplayer, difficulty choice, earning coins, final loading screen.

### Store

The **Loja** screen, opened from the lobby's left column (brought forward at the user's request, 2026-12-05). Skins do not exist yet, so buying one is "Em breve"; the chests work. Files: `ui/storePanel.ts` (DOM/CSS, `.store-*`), `render/storeThumbs.ts` (pictures), `data/store.ts` (rotation, slots, prices), `ui/strings.ts`. The user's layout reference is in `images/`.

- [decided] **Layout** (after the user's reference): blue background; top bar with back arrow, LOJA and wallet; a strip that scrolls sideways with framed blue panels, each with a dark **timer tag** above its corner; the picture fills each card (rarity color behind it), with the name and a **dark price strip** at the bottom (the card is the button). **Bottom bar split in two halves**, **Ofertas diárias | Baús**, that jumps to each section and lights up with the scroll position.
- [decided] **Scrolling:** on touch screens the strip is dragged; with a mouse (PC) a yellow **scrollbar** under the strip can be dragged or clicked, and the mouse wheel also scrolls sideways.
- [decided] **Daily offers:** the **legendary** skin is a big featured card ("Destaque"), beside a **3x2 grid with 2 epic, 2 uncommon, 2 common**. They change **every day at 21:00, device local time**; the tags count down to it. Skin rarities are their own (`SKIN_RARITIES`: common, uncommon, epic, legendary), not the weapon/card `Rarity`.
- [decided] **Pictures are the real models:** skins show the **trooper silhouette** (`art/characters/trooper_silhouette.glb`, a static black mesh the user made) until real skins exist; crates show their own models (`art/props/reward_chest_<rarity>.glb`; the cards are still pictures, the chest detail plays `chest_drop`). `render/storeThumbs.ts` renders them once to images in a short-lived WebGL context (disposed right after), the first time the store opens; a plain silhouette shows until then or if WebGL fails.
- [provisional] **Crates:** 4 for sale (comum, incomum, épico, lendário), **side by side in one row with big pictures** (changed from 2x2 at the user's request). Legendary items (skin and crate) get a soft light band that glides across and rests between passes, plus a slow breathing glow (both off under reduced motion). Opening animation and contents are being planned by the user.
- [provisional] **Chest detail** (user request, 2026-12-07): tapping a crate opens a detail view inside the store overlay, shaped like the Character Detail (strip, scrollbar and tabs hide; back/Esc returns to the strip). Left: name, rarity tag, short description and a yellow **COMPRAR + gem price** button. Center: the chest in live 3D (`render/chestShowcase.ts`, own WebGL context created on open and disposed on close) playing **`chest_drop`** once, **facing forward and turned a little to the left** (yaw -0.35); a light haptic tick on the impact frame (`drop_impact_frame`); tapping the chest replays the drop; reduced motion shows it already resting; falls back to the still picture if WebGL/the model fails. Right: **CHANCES** box, kept simple at the user's request: one row per rarity the crate can give with its % and a colored bar, read from `CHEST_RARITY_ODDS` in `data/store.ts`.
- [provisional] **Chest opening** (user request, 2026-12-07): **COMPRAR** spends the crate's gem price (in dev builds, if short of gems it opens free with a dev toast; otherwise "Gemas insuficientes"). Yields **3 / 5 / 7 / 9 items** (`CHEST_ITEM_COUNT` for common..legendary) rolled in `meta/chestRoll.ts` using `createRng` seeded per opening (`chestRng`). Each item independently rolls its `ItemRarity` from `CHEST_RARITY_ODDS` (see "Crate drop rates" below), then a weapon of that hidden tier (always shown as common), a deck card or a **weapon skin** of that rarity, even odds among the ones that exist. [decided] (user 2026-12-24) **Weapon and skin are different items**: a skin shows the weapon's own picture painted in the rarity color with "SKIN" stamped over it. The looks are not made yet, but the skin is saved (`ownedWeaponSkins`, save v12, one per weapon and rarity: `ak47:epic`). No character skins. [idea] At least one skin guaranteed in the legendary chest. At most one mythic per crate (`MAX_MYTHIC_PER_CHEST`). Items are revealed in ascending rarity order (best last) on a full-screen dark-blue overlay (`ui/chestOpening.ts`): drop (`chest_drop`) → shake loop (`chest_shake`) → tap → open (`chest_open` + interior rarity PointLight + glow burst & rays) → items one by one (with Skip) → summary grid → tap returns to the chest detail with refreshed wallet. [decided] (user 2026-12-24) **Rewards are saved** (`meta/storeChest.ts`), paid and granted in one write, and repeated items follow the same rule as the run's crate (`meta/grantItems.ts`).
- [decided] **Currencies** (user request, 2026-12-06): **gems** buy skins and crates; **coins** unlock characters and weapon mods. The price strips show `gem.png`.
- [provisional] **Prices** (wallet gems): skins 150 / 300 / 750 / 1500 (common / uncommon / epic / legendary), crates 100 / 250 / 500 / 1000 (same numbers as the old coin prices; retune later).
- Out of scope here: equipping skins, buying the daily ones, real money.

### Characters

- [provisional] The **Personagens** tab opened from the lobby left column: square cards with a head-only portrait rendered from the real 3D model (`render/characterPortraits.ts`, short-lived WebGL context disposed right after) and the name inside the card in a dark bottom strip. Only **Soldado** exists and is selected by default; 5 locked **"???"** slots with the trooper silhouette show "Em breve". Files: `data/characters.ts`, `ui/charactersPanel.ts`, `render/characterPortraits.ts`, `render/characterShowcase.ts`, `meta/character.ts`.
- [decided] **Phones (landscape, height < 520 px):** bigger cards, **3 per row**, and the list scrolls down for more characters (user request, 2026-12-05). Larger screens keep the auto-fill grid.
- [provisional] **Character Detail screen:** tapping an available card opens a 3-column landscape detail view inside the same overlay (left: name, role, description and yellow **SELECIONAR** button; center: live 3D character showcase with assault rifle in `render/characterShowcase.ts`, created on open and disposed on close, falling back to the head portrait if assets/WebGL fail; right: **ESTATÍSTICAS** with 5-segment bars for Vida and Velocidade, plus the **ESPECIAL** box). **SELECIONAR** persists the chosen character in **save v6** (`meta/character.ts`, `meta/save.ts`).
- [provisional] **Character specials:** `CharacterDef.special.damageBonus` (`weapons` + `increased`) is multiplied into `effectiveDamage` only (`systems/weaponStats.ts`; not blast damage or fire rate). `World.character` is fixed for the run (`setCharacter` before `resetWorld`, like `setDeck`) and defaults to `null` for tests and pre-v7 replay logs (`SURVIVOR-RUN v7` logs `character`, while v1-v6 logs replay with `null` so old replays stay deterministic).
- [provisional] **Soldado special ("Mão firme"):** +10% damage with **rifles** (the `rifle` class; was the assault rifle only, user decision 2026-12-05; widened to the class 2026-12-06).
- [decided] **Unlocking with coins** (user request, 2026-12-06; replaces "never purchased" under "Characters" below): each `CharacterDef` has `unlockPrice` in wallet coins (0 = starter, owned from the first save). Locked cards show only a lock: the price appears **only after a tap** (user correction, 2026-12-06). An available character not owned yet shows **DESBLOQUEAR + price** on the detail screen: the first tap arms it ("Confirmar"), the second pays, unlocks and selects it; not enough coins = toast "Moedas insuficientes". Tapping a "???" placeholder shows a toast "Em breve · N moedas" until it exists. The header shows the wallet (coins and gems). Coins and ownership are written in one save (`meta/character.ts`, `unlockCharacter`).
- [provisional] Price: 1000 coins per character (`LOCKED_CHARACTER_PRICE`).
- [decided] **Save v7:** `ownedCharacters` (starters always included; unknown ids dropped) and `ownedMods` (see "Weapon mods"). The selected character must be available and owned, else it falls back to the default.

### Arsenal

The loadout screen, opened from the **Arsenal** tile in the lobby's left column (brought forward at the user's request, after Lobby 1.0). Files: `ui/arsenal.ts` (DOM/CSS, its own `.arsenal-*` namespace), `meta/loadout.ts` (what is equipped), `ui/strings.ts`.

- [decided] **What it equips:** the three loadout slots, in order **primary, secondary, melee** (`SLOT_PRIMARY/SLOT_SECONDARY/SLOT_MELEE` in `data/weapons.ts`), plus the **deck of 5 cards** on the CARTAS tab (see "Deck cards" below).
- [decided] **Not part of the simulation:** like the rest of the lobby, it never touches `core/` or `InputState`. It writes the equipped ids to the save; the run start turns them into the run's loadout.
- [decided] **Eligibility comes from `slotOf`** (`data/weapons.ts`), not from a new field. Today that means the **secondary slot has only the pistol**, because `slotOf` sends every gun but the pistol to the primary slot. The screen shows a single-option slot as equipped, without pretending there is a choice. [open] Adding more secondaries, and a real slot field in `data/`, was deferred by the user until the lobby works.
- [decided] **Reuse, no new 3D art:** all eight weapons already have `art/weapons/<id>.glb`, a preview and `src/ui/weaponIcons/<id>.png`. The screen uses `weaponIconUrl(id)` and `strings.weapons[id]` (`ui/weaponBar.ts`), so the Arsenal presents a weapon the same way the in-run weapon bar does. Weapon stats are read from `WeaponDef`, never hardcoded.
- [decided] **Panel shape:** a full-screen overlay built on the **structure and CSS of the shop** (`ui/shop.ts`, `.shop` in `style.css`), copied into an `.arsenal-*` namespace rather than called directly, because `createShopPanel` takes a `World` and the lobby must not reach into `core/`.
- [decided] **Layout:** left rail = the three slots as tabs, each showing the equipped weapon's icon and name, plus the **CARTAS** tab (5 pips + "Deck N/5"). Main area = the weapons eligible for the selected slot, as a row that scrolls horizontally on short screens and wraps vertically from 520 px of height, like `.shop-row`. Header = title, wallet coins and ✕.
- [decided] **Equipping is one tap:** tapping a weapon equips it immediately and the slot tab updates. No confirm button. Mobile rules are the lobby's: targets >= 48 px, sizes in `N * var(--u)`, safe area, and under 379 px of height the labels go away (icons only).
- [decided] **PC:** the same DOM, enriched under `@media (hover:hover) and (pointer:fine)` with hover states and `data-key` hints. Keyboard: ←→ moves inside the weapon row, ↑↓ changes slot, Enter/Space equips, Esc closes. This is the **first** keyboard-navigable panel in the project (nothing in `src/` has `tabindex`, a focus trap or arrow navigation), so the Arsenal owns its own key handling, scoped to "panel open". It must not lean on `ui/hotkeys.ts`, which `game.ts` only installs after the first JOGAR, while the Arsenal can open before any run exists.
- [decided] **Replays record the loadout:** the input log is **`SURVIVOR-RUN v5`**, adding the loadout ids; logs v1-v4 have no field and mean `defaultLoadout`. This is required, not cosmetic: `core/checksum.ts` mixes the loadout into the checksum, so a run played with a custom loadout would replay against the default and diverge. `core/replay.ts` rebuilds with the logged loadout.
- [decided] **Applying it to a run:** `createWorld` already accepts a `loadout`, and `resetWorld` restores `initialLoadout`. Since the `World` is created once and kept across runs, the equipped loadout is applied at every run start through `setInitialLoadout` in `core/world.ts`, in the same shape as the existing `setBoxDay`.
- [decided] (user 2026-12-24) **Unlocking weapons:** the player starts with **M16, pistol and knife**. The others come from the run's crate (luck) or are **bought with wallet coins** here: a locked card is dimmed with a lock and its price; the first tap asks, the second one buys and equips it. It cannot be modified while locked. DEV (`?debug=1`): everything counts as owned, nothing is written.
- [decided] (user 2026-12-24) **The AK-47 will be a gift at the end of the tutorial.** There is no tutorial yet: until then it comes from crates or coins like the others.
- [decided] (user 2026-12-24) **Every weapon is a common item**: only skins (when they exist) and cards have rarities. Chests show weapons as "Comum" and a repeated one pays like a common item (10 coins). This does not touch the Mystery Box rarities of a run.
- [provisional] **Prices** (`data/unlocks.ts`, unchanged by the rule above): 500 = AK-47, M1911, MP5, axe; 1000 = shotgun 870, Uzi, revolver, katana, Springfield, pickaxe; 1500 = short shotgun, tactical shotgun, M24; 2500 = SCAR, cutlass, M60. The four prices are hidden tiers (`WEAPON_TIER`: uncommon, rare, epic, legendary) that also set how often a weapon comes out: the SCAR needs a legendary roll, but shows as common.
- [decided] **Save v11:** `ownedWeapons` and `pendingCrates`. Older saves go back to the 3 starter weapons and the starter card; weapon XP, coins, mods and records stay. The loadout and the deck are checked against what is owned when they are read (`equippedLoadout`, `equippedDeck`).
- Weapon mods and deck cards have their own sections below.

### Deck cards (Arsenal CARTAS tab)

Brought forward at the user's request (2026-12-05). Card list: `agents/CARDS.md`. Files: `data/cards.ts` (definitions, `DECK_SIZE`, effect sums), `meta/deck.ts` (equip / unequip), `ui/cardsPanel.ts` (the tab), `systems/weaponStats.ts` + `systems/spawn.ts` (effects), `core/world.ts` (`World.deck`, `setDeck`).

- [decided] **This changes "Cards and build":** besides (and before) the planned in-run level-up cards, the player **owns** cards outside the run and equips a **deck of 5** in the Arsenal; the run starts with them and they last the whole run. The in-run level-up offer was dropped (user 2026-12-21).
- [decided] **One deck, 5 slots, unique cards** (a card never takes two slots). Slots may stay empty.
- [decided] **UI:** the CARTAS tab shows the 5 deck slots on top and the whole collection under it (rarest first). Tap a collection card = put it in the first free slot, or take it out if already in the deck; tap a deck slot = take it out. Deck full = toast "Deck cheio". Rarity = frame/ribbon color from `RARITIES`; the mythic card has a light sweep (off under reduced motion). Same mobile rules as the Arsenal; ←→ moves inside the focused group on PC, ↑↓ changes tab.
- [decided] **Save v4:** `ownedCards` and `deck` (card ids, validated one by one; known, unique ids, max 5; not owned ones are left out when the deck is read).
- [decided] **Replays:** the input log is **`SURVIVOR-RUN v6`** with `deck` (card ids); v1-v5 have none = no cards (`runDeck`). The deck is mixed into `worldChecksum`. `cardList` order is the checksum index: append, never reorder.
- [decided] (user 2026-12-24) **Owning cards:** every card is locked except the common **+10% damage** (`starterCards`). They come from the run's crate and are not sold. The collection shows the locked ones dimmed, with a lock.
- [provisional] **Stacking:** cards of the same stat add (`increased`), then multiply with the shop upgrade and potion. +10% and +15% damage = +25%.
- [provisional] **"Damage" without a weapon type** applies to every weapon (guns and melee).
- [provisional] **"Speed with melee weapons"** = attack speed (swings per second; the hit delay shrinks with it), not movement speed.
- [provisional] **"Area damage with shotguns"** = the shotgun's blast damage (`blastDamage`), not its radius.
- [provisional] **Ignore armor (mythic):** armored zombies (knights) spawn with the walker's health (no `hpMul`); they still stop piercing shots and take half knockback.

### Weapon mods

The **MODIFICAR** screen inside the Arsenal (brought forward at the user's request). Each weapon has its own progression track: using the weapon earns XP on it, and levels unlock modifications. **The modifications themselves are not decided yet** — the user named "more bullets, more fire rate and so on" as examples only — so every reward on the track is a placeholder marked under construction. Files: `ui/arsenal.ts` (the button and wiring), `ui/weaponModsPanel.ts` (the showcase, XP bar and track), `render/weaponShowcase.ts` (dedicated 3D turntable), `data/weaponMods.ts` (levels, curve, track), `meta/weaponXp.ts` (XP per weapon), `core/world.ts` + `systems/collision.ts` (the XP source), `game.ts` (banking at run end).

- [decided] **Opens for the selected weapon**, equipped or not, so all eight weapons have a visible track.
- [decided] **The XP accrues for real**, even though the rewards are placeholders: the user asked for it so the progression can be tested.
- [decided] **Level 50 is the maximum** (`MAX_WEAPON_LEVEL`), with **10 mod slots** along it (`MOD_SLOT_COUNT`). An earlier version wrongly had 10 levels with one slot each; the user corrected it to 10 items over 50 levels.
- [provisional] **One mod slot every 5 levels** (`LEVELS_PER_MOD`): levels 5, 10, ..., 50. The track shows these 10 nodes; the "current" node is the next slot to unlock.
- [decided] **XP curve:** going from level L to L+1 costs `round(60 + 6 × L^1.5)` (`XP_BASE`, `XP_SCALE`, `XP_EXPONENT`): cheap early (66 XP for 1→2, 250 for 10→11), steeper later (2,118 for 49→50). Level 50 totals 44,308 XP.
- [decided] **XP comes from kills made while holding the weapon**, `XP_PER_KILL` = **5** each, flat. The first value (25) levelled too fast: a quick 8-round test match took a weapon to level 13. The user chose flat 5 for more grind: an 8-round match (~120 kills) gives ~600 XP (level 6) and maxing a weapon takes ~74 such matches (~12 matches of 25 rounds). A round-scaled rule (2 + round/2 per kill) was offered and not picked.
- [provisional] **Showcase above the XP bar and track:** displays the selected weapon's 3D model slowly rotating in side view (paused under `prefers-reduced-motion`) inside a dedicated small WebGL canvas (`render/weaponShowcase.ts`) created only while the panel is open and disposed on close so no second WebGL context stays alive; falls back to the 2D `weaponIconUrl` silhouette if models are not loaded yet or WebGL fails, and swaps to 3D automatically once the lobby's `CharacterAssets` arrive. Around the weapon sit the 10 placeholder mod slots (levels 5, 10, ..., 50) (left and right columns on wide screens, a horizontal row under the weapon on narrow/portrait mobile) plus an equipped-mods counter.
- [decided] **Buying mods with coins** (user request, 2026-12-06; replaces the auto-equipped placeholders): reaching a slot's level puts it **on sale** for wallet coins (gold frame, "Comprar", coin price); the first tap arms it, the second pays; a bought slot is **equipped** ("Equipado"). Unreached slots show a lock, "Nível N" and the price; tapping says "Alcance o nível N para comprar". Not enough coins = "Moedas insuficientes". Files: `meta/weaponModsOwned.ts` (`buyWeaponMod`, coins and ownership in one save), `ui/weaponModsPanel.ts`. The mods still do nothing (under construction).
- [provisional] **Mod prices:** slot n (1..10) costs n × 100 coins (`MOD_PRICE_STEP`, `modPrice`): 100 at level 5 up to 1000 at level 50.
- [decided] **Persistence:** `ownedMods` in save **v7**, the bought track levels per weapon id (unknown ids and non-track levels dropped, sorted, unique).
- [decided] **The simulation counts per weapon id.** `World.weaponKills` (`Record<WeaponId, number>`, pre-populated over `weaponIds` in `createWorld`) is incremented in `damageEnemy` from the weapon held at that instant (`loadout[player.slot]`) next to `world.kills`, zeroed in place in `resetWorld` and mixed into `worldChecksum` in `weaponIds` order, so a replay reproduces it and a mid-run swap into a slot cannot move earlier kills.
- [decided] **Banking happens at run end**, in `game.ts`: leaving to the lobby or dying reads `weaponKills` directly, turns each weapon's kills into XP (`XP_PER_KILL`) and writes it through `meta/weaponXp.ts`. A **replay never banks XP**, or replaying a run would award it twice. XP is lost if the tab is closed mid-run; acceptable while this is a test feature.
- [provisional] **Known misattributions**, all from `damageEnemy` being shared and not knowing the damage source. They are acceptable for a placeholder XP system and worth revisiting when the real rule is decided:
  - a **turret** kill credits whatever weapon the player is holding;
  - a **projectile already in flight** when the player switches weapons credits the newly held weapon, including blast and pierce damage;
  - the dev `killAll` increments `world.kills` through `clearEnemies` without passing `damageEnemy`, so those kills credit **no** weapon and `sum(weaponKills) < kills` in a run that used dev commands. Left as is on purpose: crediting cheat kills to weapon XP would pollute the numbers being tested.
  - melee is safe: `switchSlot` clears `swingTimer` and `updateMelee` drops the swing when the held weapon is not melee.
- [decided] **Persistence:** total XP per weapon id in the meta save, which reached **v3** for it (`meta/save.ts`). Only the total is stored and the level is always derived by `weaponLevel`, so retuning the curve can never leave a save inconsistent. The migration validates entry by entry: an unknown id is dropped and a bad value becomes 0, so one bad entry never discards the others.
- [decided] **Real mods, rifles first** (user 2026-12-17, list in `agents/UPGRADES.md`). Each class gets 10 mods on the track (levels 5..50, bought with coins as before). The **rifles** (M16, AK-47, SCAR) have theirs; the other classes still show "Em construção". Data: `classMods` in `data/weaponMods.ts`, texts in `strings.arsenal.modDefs`.
- [decided] **At most 5 mods equipped per weapon** (`MAX_EQUIPPED_MODS`). The **extended magazine and the drum are exclusive** (group `mag`): equipping one swaps the other out, even with 5 on.
- [decided] **Screen:** the 10 slots around the turning weapon became **5 equip squares** (3 left, 2 right). The track below shows every mod with its 3D icon, name and effect. Tapping a bought mod sends it (with a short flying icon) to the first free square; tapping it again, or tapping its square, takes it off. Equipped nodes are green with a ✓. A line above the track shows the effect of the last mod touched.
- [decided] **DEV:** with `?debug=1` every mod counts as bought (`setUnlockAllMods`), without coins or levels and without writing `ownedMods`.
- [decided] **Save v9:** `equippedMods` per weapon id (sanitized: known mods of the class, unique, one per group, max 5). Ownership is checked again at run start (`equippedModsFor`).
- [decided] **In the run:** the run start reads the equipped mods of the loadout weapons (`game` option `mods`), `setWeaponMods` + `resetWorld` apply them with `moddedWeapon`, which returns a modified **copy** of the `WeaponDef` (magazine, reload, spread, damage, fire rate, pierce, armor) plus `special` (marked target, critical, explosive every Nth shot, laser). HUD, reload animation and replays need nothing else. A Mystery Box weapon comes without mods; the dev bots have none.
- [decided] **Replays:** run log **v9** has `mods` (only when any); older logs = none (`runMods`). Mixed into `worldChecksum` only when set, so older runs keep their checksum.
- [provisional] **Rifle values** (UPGRADES.md): extended mag +30%, laser −40% spread + beam, heavy ammo x2 damage (was +25%), fast reload −35%, piercing +2 zombies and through armor (it does not touch the knight's health, unlike the mythic card), light trigger +25% fire rate, drum x2 magazine, marked target +10% per earlier hit on the same zombie up to +100% (`Enemy.marks`, reset on spawn), critical 15% for x3 (seeded RNG, one roll per shot), overload x4 damage (was x2) and every 10th shot of the run (`player.shots`) explodes (1.5 m, blast = shot damage). User 2026-12-17 after a round-65 test: the max build felt weak (AK-47 3.25); heavy ammo x overload now gives x8 (AK-47 10.4, M16/SCAR 8).
- [decided] **Shotguns** (870, tactical, sawed-off) have their 10 mods too (user 2026-12-17). [provisional] values: extended tube +3 shells, choke fan x0.55 and +40% range, buckshot x2.5 damage, double load −50% reload, flaming shells (3 s fire, 4% of max HP per second), brutal kick (push 10 m/s on survivors, half on armor, x0.2 on bosses), extra charge +4 pellets, wildfire (flaming + a burning zombie sets the ones touching it on fire, checked every 0.5 s), explosive shells (blast radius x1.5 and damage x5), dragon's breath (x2.7 damage, sets fire, a zombie that dies burning explodes 1.8 m for 2x the shot's damage). Max pellet damage: buckshot x dragon = x6.75 (870 1.5 -> ~10, sawed-off ~12).
- [decided] **Max damage rule** (user 2026-12-17): with the right mods every gun class reaches about **10 damage per bullet/pellet** in its best build (rifles: heavy x2 x overload x4; shotguns: buckshot x2.5 x dragon x2.7; SMGs: hollow points x3.5 x storm x4; pistols: magnum x3 x akimbo x2.8). New classes follow it. Exception: snipers (base 5, one slow shot) reach 25 (heavy caliber x2 x railgun x2.5), so their per-second damage stays close to the others.
- [decided] **SMGs** (SMG, Uzi) have their 10 mods (user 2026-12-17). [provisional] values: extended mag +10 (group mag), grip −30% spread, hollow points x3.5 damage, quick hands −40% reload, ricochet (a bullet jumps once to the nearest zombie within 7 m it has not hit), turbo trigger +30% fire rate, drum (magazine at least 60, group mag), frenzy (each kill +5% fire rate up to +50%, lost after 2 s without a kill), shock rounds (10% per shot: stuns the target 0.8 s and arcs to the 3 nearest zombies within 4 m for the shot's damage; bosses are hurt, never stunned), bullet storm (x4 damage, magazine at least 80, 3 ricochets, every 100 kills 5 s without spending ammo). Frenzy and storm count every kill of the run while the modded SMG is in hand. Shock arcs are drawn by `render/shockView.ts`.
- [decided] **Snipers** (M24, Springfield) have their 10 mods (user 2026-12-17). [provisional] values: extended mag +3, scope +30% range, heavy caliber x2 damage, smooth bolt +25% fire rate, full penetration (pierces the whole line, ignores armor), fast reload −35%, giant slayer (each hit also removes 5% of max HP, 1% on bosses), head burst (a zombie the shot kills explodes 1.5 m for half the shot's damage, through the `world.bursts` queue), critical (30% for x3), railgun (x2.5 damage, shot 2x faster, pierces everything, and each shot leaves a burning trail up to 30 m for 3 s that sets zombies standing on it on fire: 3 s, 4% of max HP per second). Trails live in `world.trails` (16), checked every 10 steps in `systems/burn.ts`, drawn by `render/trailView.ts`.
- [decided] **Light machine guns** (M60) have their 10 mods (user 2026-12-24, table in UPGRADES.md). [provisional] details the table left open: the two belts stack (60 -> 90 -> 135); bipod counts as standing still when the player did not move this step; suppressing fire 1.5 s, bosses lose half; tracer = every 5th shot, 2 zombies, fire 3 s at 4% per second; spin-up takes 2.5 s of fire and is lost 0.3 s after the last shot (reloading loses it); endless belt uses the SMG's bullet storm; burning barrel uses `World.trails` (14 m, 2 s): holding the aim keeps one line alight, sweeping lays a new one every 0.2 s at most.
- [decided] **Pistols** (pistol, M1911, revolver) have their 10 mods (user 2026-12-17). [provisional] values: extended mag +50%, red dot −40% spread, magnum x3 damage, speed loader −50% reload, headhunter (25% for x3), hair trigger +30% fire rate, long barrel (+1 pierce, +30% range), execution (a hit leaves a non-boss zombie below 15% of max HP dead), chain shot (a critical hit jumps to the 3 nearest zombies within 4 m for its damage; only with a crit source such as headhunter), akimbo (x2.8 damage, magazine x2, two bullets side by side 0.4 m apart). Shock rounds and chain shot share `chainArc` in `systems/collision.ts` and the arcs drawn by `render/shockView.ts`. Akimbo does not draw a second pistol yet.
- [decided] **Melee mods** (user 2026-12-17, `UPGRADES.md`): each melee weapon has **its own 5 mods** (`weaponOwnMods` by weapon id, before `classMods`; appended to `modList`). [provisional] values; the best build raises damage (user: "doesn't have to be exactly 10, but it must go up"):
  - Knife: piercing stab (30% per swing: the stab also goes 2.5 m further and hits 2 more zombies), quick hands +35% speed, bleed (3% of max HP per second for 4 s, bosses 1%), critical 25% x3, thousand cuts (x5 damage, every hit also cuts the line 6 m ahead, kills heal 1 HP).
  - Katana: flaming blade (fire 3 s, 4%/s), long blade (arc x1.35, +0.5 m), wildfire, fire wave (every 4th swing that hits: a 7 m line of fire, burning trail 1 s), inferno (x3 damage, 360-degree slash, fire, zombies dying burning explode).
  - Axe: heavy blow +50% knockback, armor breaker x2 on armored, ground slam (every 3rd hit: half damage + 1 s stun within 2.6 m, blast ring), execution (below 20%, never bosses), earthquake (x2 damage, every swing slams 3.5 m).
  - Cutlass: life steal (15% per zombie hit, +2 HP), sharpened edge (x2, was +30%), shock (20% per swing: lightning to 3 zombies, stuns), momentum (frenzy: +5% speed per kill up to +50%, 2 s), **ghost crew** (x2 damage; each zombie hit by a swing has a 10% chance to call 2 ghost pirates that kill zombies in one slash (bosses: swing damage) for 1.5 s, then 15 s of rest; it was 15% per kill and 2 s until 2026-12-22 (user: they hardly showed up in high rounds); `systems/ghosts.ts`, `render/ghostsView.ts`; user 2026-12-21, replacing the fury). Former level 50: **pirate's fury**, now Jack's ult (see Ults); its button, cooldown and G key are gone, and the input log keeps the unused `special` column. Katana fire slashes are orange; bleeding zombies drip red (`render/burnView.ts`).
  - The Mystery Box gives melee weapons their own rarity builds (see "Mystery Box").
- [decided] **Fire** (`systems/burn.ts`, after collision): `Enemy.burnTimer/burnShare/burnSpread/burnBlast`, `maxHp` set at spawn. More fire never stacks: the stronger share and the longer time win. Bosses burn at most 1% per second (`BOSS_BURN_SHARE`). Dragon explosions wait in `world.bursts` (64 at most) and at most 16 go off per step, so chains are spread over steps. The render draws two additive cones per burning zombie (`render/burnView.ts`, 96 at most); the fire ticks do not play the hit flinch.
- [decided] **Melee track: 5 items**, one every 10 levels (10, 20, ..., 50), priced 200..1000 (`rewardTrackFor`, `MELEE_LEVELS_PER_MOD`; user 2026-12-17). Their content: see "Melee mods" below. A melee weapon equips at most **3** mods (guns 5; `maxEquippedFor`, user 2026-12-17); the panel shows 3 squares (2 left, 1 right). Bought melee levels that are not on the new track (5, 15...) are dropped by the save migration.
- [decided] **Mod icons:** `src/ui/modIcons/<modId>.png`, rendered from `art/weapons/mods/mods.blend` (see MODELS.md "Mod icons"). The weapon models are not changed.
- Out of scope here: mods for the other classes, rerolling mods, and showing the mods on the weapon model.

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
- [provisional] Budget: ~150 MB RAM, **50 active enemies** (was ~120; user 2026-12-09: fewer on screen so characters, weapons and zombies can get more detail; the APK estimate is ~14 MB, so there is room), enemy pool 64 (`arena.maxEnemies`), few draw calls, low triangle count per zombie. Measure on device.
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
- [decided] Each round has a time limit. Killing every zombie of the round ends it early. If the time runs out with zombies alive: **mission failed**: a "mission failed" screen with "Jogar de novo" and "Voltar ao lobby" (see "Lobby").
- [decided] Intermission between rounds with a **skip button**; when it ends, the next round starts. Round 1 starts right away. No zombies during the intermission.
- [decided] Zombies get stronger the further you go, so the player needs upgrades (weapon, cards).
- [provisional] Numbers (`data/rounds.ts`): time limit 5 min, intermission 1 min, count `6 + round * 2` (max **50** alive at once, `spawn.maxAlive`; the rest of the round waits and spawns as others die), HP `3 * 1.06^round`, speed constant for now, spawn interval `1.0 - 0.05 * round` s (min 0.25 s).
- [decided] Between rounds: use the box, sell cards, use the shop.
- [decided] Kills give **points** (spent on the Mystery Box) and ~~XP (level up, pick 1 of 3 cards)~~ (in-run level-up dropped, user 2026-12-21).

### Weapons and ammo

- [decided] Five weapons at first (13 guns since the second set, below) (`data/weapons.ts`, models in `art/weapons/`): **pistol**, **assault rifle**, **SMG**, **shotgun**, **sniper**. The run starts with the **pistol**. Getting new weapons: dev panel today; later unlocked in the lobby and from the Mystery Box (key from bosses, see "Mystery Box").
- [decided] **Weapon classes** (user request, 2026-12-06, to prepare new weapons): every `WeaponDef` has a `weaponClass`: `rifle`, `smg`, `lmg`, `shotgun`, `sniper` (primary), `pistol` (secondary), `melee`. `slotOf` uses it. Cards (`requiresTag`), shop upgrades (`classes`) and character specials (`damageBonus.classes`) target classes, so a new weapon of a class gets them. The Arsenal card shows the class above the name.
- [provisional] **Second weapon set** (user request, 2026-12-07), added at the end of `weaponList` (old runs keep their indices); stats not set by the user copy the class weapon, reload = clip length:
  - **AK-47** (rifle): more damage (1.3) and a bit slower (7/s) than the M16. **SCAR** (rifle): same as the M16.
  - **Uzi** (SMG): the MP5 with 25 rounds.
  - **Escopeta tática** (shotgun): 8 shells, reload 3.67 s. **Cano curto** (shotgun; the class label already says Escopeta): 5 shells, more damage (1.8 vs 1.5), wide fan (34°) that dies close (lifetime 0.27 s vs 0.4).
  - **Pistola 1911** (pistol): less damage (1.0 vs 1.2). **Revólver** (pistol): 8 rounds.
  - **Springfield M1903** (sniper): 5 rounds, reload 2.67 s (vs 2.17).
  - They enter the Mystery Box daily pool too (it draws from every weapon, so the pools of past days changed).
- [decided] (user 2026-12-24) **Pickaxe** ("Picareta"), melee weapon with a top-down strike. [provisional] The heaviest and slowest blow: 9 damage, 0.8/s, 1.8 m, 60° arc (it hits what is right in front), push 6; from crates or for 1000 coins. 5 mods (`UPGRADES.md`) and Mystery Box builds since the same day; it is the only weapon that drops coins and gems from zombies (`mine` in `systems/melee.ts`, `World.gems`, shown in the HUD once there is one). [open] Whether Bombernite's bonus (axe) covers it too.
- [decided] (user 2026-12-24) **M60**, the first **light machine gun**: new class `lmg` ("Metralhadora leve", primary slot), **60 rounds**. It has 10 mods and is in the Mystery Box (see "Weapon mods"). [provisional] 9 shots/s, 1.2 damage, 4.5° spread; [decided] 4.5 s reload, the slowest of all (user 2026-12-24; new belt); unlocked from crates or for 2500 coins.
- [provisional] **Weapon names** (`strings.weapons`, after the 3D models): assault rifle = **M16**, SMG = **MP5**, shotgun = **Escopeta 870** (pump), sniper = **M24** (bolt action). Ids stay the same (`assault_rifle`, `smg`, `shotgun`, `sniper`).
- [decided] **Loadout in the run:** 3 slots, **primary** (rifle, SMG, light machine gun, shotgun, sniper), **secondary** (pistol) and **melee** (knife, katana, axe, cutlass, pickaxe). Switching is through the weapon bar (Mobile UI), Q or the mouse wheel.
  - The input command is `switchWeapon` (slot). It is in the input log as the 10th field of `c`, slot + 1; older v4 runs have none.
  - Each slot keeps its own magazine while holstered.
  - Switching cancels a reload or a swing in progress.
  - There is no firing for **0.35 s** [provisional] (`SWAP_TIME`).
  - Dev `weapon:<id>` puts the weapon in its slot and equips it.
- [provisional] Run loadout until the Arsenal (lobby) works: rifle + pistol + knife, starting on the pistol (`defaultLoadout`).
- [idea] **Tutorial** starts with the pistol only.
- [idea] **Loadout in the lobby:** outside the tutorial, the player picks the loadout (primary, secondary, melee) before the run.
- [idea] **Box (chest):** has **special and modified weapons**.
- [idea] **Weapon mods in the inventory:** mods are unlocked by **leveling up the weapon** (weapon XP/level). Details open: how a weapon gains XP, which mods exist, how this fits with "meta-progression is unlocks only".
- [decided] **Magazines + reload.** Each shot uses one round; an empty magazine stops the gun. Reload is **automatic when the magazine is empty** (user 2026-12-24); with rounds left the player reloads by hand: **R** on PC, a round button by the ammo counter on mobile. The automatic one is sent as the same `reload` command (`needsReload`), so runs replay exactly. It takes the reload animation's time and always fills the magazine. You cannot shoot while reloading; you can reload while hidden.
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

- [decided] Opened with a **key**. Specific bosses drop keys (boss rounds every 10 rounds [provisional, test value], see "Bosses"); which key each boss drops is [open].
  - [decided] (user 2026-12-17) **Every boss drops 1 key** when it dies (`BOSS_KEY_DROP`, in `damageEnemy`); a run starts with 0 keys and each opening spends one. Keys pile up (one per boss), but the box opens **once per intermission** (`BoxState.openedRound`; the button greys out as "Aberta"), so the player gets to play the next round with the prize instead of rolling until a good one. **DEV** (`?debug=1`) gets `DEV_KEYS` (999) at the start of each run plus `boxFree` (no once-per-intermission limit), through tick-0 dev commands (so the log replays them), and the HUD shows the keys as ∞.
  - The roulette HUD resets its result timer on a new roll (opening again right after a roll used to close the new roulette at once).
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
  - [decided] **Rarity builds** (user 2026-12-17, `data/boxBuilds.ts`): a box weapon comes with ready-made mods by rarity: common 1 mod (track levels 10-30), rare 2 (10-50), epic 3 (10-40), legendary 4, mythic 5 (the strongest build of the class). Lower rarities have several builds (common 4, rare and epic 3, legendary 2, mythic 1); the daily pool picks one per entry (`BoxEntry.build`, a second RNG pass after the weapons, so the weapons of a day did not change), so the same weapon and rarity changes build from day to day. Builds are per class (all rifles share them, etc.).
  - [decided] The box build **replaces** the player's own mods for that weapon ("opening the box swaps your weapon"; the box is for beginners, the future tutorial will say so).
  - [decided] (user 2026-12-17) Melee weapons have box builds too, **per weapon** (`boxBuildsById`, their own mods): common/rare/epic 3 builds each (only 3 mods fit the common range), legendary 2, mythic all 5. The box ignores the 3-mod melee equip limit (`moddedWeapon(def, ids, max)`), so a legendary/mythic melee weapon carries 4/5 mods.
  - The roulette result shows the build's mod icons. Runs recorded before the builds (with a box prize) no longer match their checksum.
  - The weapon bar shows a box weapon in its rarity color.
- Dev commands: `keys:N`, `box:<weapon>:<rarity>[:<build>]`, and `endRound` (also the "Fim da rodada" button in the DEV panel) to reach the intermission fast.
- [superseded] Costs points, appears at a random spot on the map, "teddy bear" moves it; replaced by the key + daily pool above.
- [superseded] The player carries 2 weapons; now the loadout has 3 slots and the prize replaces the weapon in its slot.
- The end-of-run reward is called a **Reward Crate**, to avoid confusion.

## Characters

Overall status: [idea] in development. More characters to come.

- **Soldier:** better with rifles and machine guns. +5% fire rate with those weapons. [provisional, 5% is small; tune by playing]
- **Huntress:** better with shotguns. Deals extra damage to some enemy type that appears. [open: which enemy type]
- **Ninja:** better with melee weapons. [superseded by the playable Ninja below]
- [decided] **Character names (user 2026-12-19):** the player sees a name, not the archetype: Soldado = **Ryan**, Ninja = **Ryu**, Cowboy = **John**, Pirata = **Jack**, Mystic = **Misty**, Miner = **Bombernite** (one word; "nite" as in night, not "knight"). Only `CharacterDef.name` changed; ids, models and files keep the archetype names (saves and replays depend on the ids), and so do these docs.
- [decided] **Playable roster (user 2026-12-16):** Soldado (starter), **Ninja**, **Cowboy** and **Pirata**, 1000 wallet coins each, same HP and speed as the Soldado. They took the `locked1-3` slots in `CHARACTERS` (checksum order); 2 "???" placeholders remained. **Misty** and **Bombernite** joined on 2026-12-19 (user), same price, HP and speed, in the slots of `locked4-5`. The **gunner** (model `rambo`) joined on 2026-12-24 (user), same price, HP and speed, in the slot of `locked6`; one "???" (`locked7`) stays at the end. Specials (`damageBonus` matches a weapon class OR a weapon id):
  - Ninja, "Lâmina silenciosa": +30% damage with the katana.
  - Cowboy, "Gatilho rápido": +30% damage with the revolver.
  - Pirata, "Abordagem": +30% damage with shotguns and his cutlass ("Sabre do pirata", a melee weapon anyone can equip; he holds it in the lobby).
  - [provisional] Mystic, "Terceiro olho": +30% damage with snipers.
  - [provisional] Miner, "Braço de mina": +30% damage with the axe.
  - [decided] (user 2026-12-24) Gunner, "Dedo pesado": more damage with light machine guns ([provisional] +30%). [open] His name: "Rambo" is shown for now, a film trademark, so it needs another one before the release.
- [decided] **Ults (user 2026-12-21, replaces the 2026-12-17 "active specials" idea):** besides the passive bonus, each character gets an ult built on their own animation. **50 zombies killed** (`ULT_KILLS`, same for everyone; user 2026-12-24, it was 40) make a button appear on the HUD (X on PC); using it starts the count over, and kills made by the ult do not count for the next one. The charge carries over between rounds. Regular and armored zombies die at once; bosses lose at most ~25-30% of their max HP per ult. It works with any weapon equipped; the equipped gun does not fire or switch meanwhile. Data in `src/data/ults.ts`, rules in `src/systems/ult.ts`.
  - **Ryu** (`dash_katana`): dashes 8 m (user 2026-12-21, after trying 5 and 10 m, clip dash `f15–51`) straight at the **nearest zombie** (up to 14 m; user 2026-12-21, following the move stick sent him backwards while aiming), or where he is walking/facing when nobody is near, through zombies but not walls, killing everything within 1.5 m of the path; also an escape. Boss 25%. [provisional] immortal during it.
  - **John** (`fan_revolver`): 6 homing bullets, one hit kills, and they go through whoever is behind. Boss 5% per bullet. The game runs at 45% speed and the screen turns brown, like Red Dead's dead eye. He can walk and be hurt. The slow motion only changes how fast real time feeds the fixed steps, so replays are not affected.
  - **Misty** (`tarot_barrage`): floats in place, immortal, and throws 8 cards that explode (2.5 m) on the zombies around her (up to 7 m), or in a 4 m ring when nobody is close. Boss 3.5% per card.
  - **Jack** (`cutlass_spin`, user 2026-12-21; it was the cutlass's Pirate's fury): 3 full turns with the cutlass, whatever is equipped; each turn (frames 18, 28, 38) kills everything within 3.5 m. He can walk meanwhile. Boss 8% per turn. [provisional] immortal during it.
  - **Bombernite** (`aim_bundle` + `throw_bundle`, user 2026-12-21, like Dynamike's super in Brawl Stars): aims, then throws the giant dynamite bundle up to **6 m**; it blows up 0.25 s after landing and kills everything within **3.5 m**. Boss 25%. Aiming is free (the charge is spent on the throw): he walks, does not shoot or reload, can be hurt. Touch: the ULT button becomes a stick; how far it is dragged = how far it goes, letting go throws. PC: X aims with the mouse, left click throws, X or right click cancels. [provisional] A finger back at the center cancels, a quick tap throws at the nearest zombie in range; the end of the round or hiding puts it away with the charge kept; walls do not stop the throw or the blast.
    - Sim: `Player.ultAiming`, `World.ultBomb`, commands `ultThrow` (m) and `ultCancel`. In the input log the `ult` column is a bit set (1 use/aim, 2 throw, 4 cancel) with an optional 14th column, the distance in cm. Render: `ultAimView.ts` (circle, arc, range), `ultBombView.ts` (flight and blast).
  - **Gunner** (`power_up`, user 2026-12-24): he powers up (1.67 s) and, for **45 s**, fights as usual with a **red aura**, **300 health** (it starts full), **faster**, **x3 damage** (his +30% on top, blasts too) and **1.2 s reloads** with every gun (user 2026-12-24; one already going speeds up, quicker ones stay as they are). [provisional] +40% speed; while the clip plays he stands still and takes no damage; the boost starts on frame 16; what he kills during it does not charge the next one; when it ends, health above 100 is lost; the 45 s keep running between rounds. The seconds left show in the ULT button's place.
    - [open] **The aura hurts** zombies within 2.2 m (user: in the game for now, still deciding whether it stays): 50% of max HP per second, bosses 0.5%. `auraShare: 0` in `data/ults.ts` turns it off, bosses too.
    - Sim: `Player.rageTimer` and `Player.maxHp`, `activeRage` in `systems/ult.ts`. Render: `rageView.ts`.
  - **Ryan** (`rifle_burst`, user 2026-12-21): pulls the assault rifle off his back, whatever is equipped, and fires **20 big bullets** (one every 3 frames from 16 to 73; 3.5 s in all) by himself **wherever the player aims**; he walks and turns meanwhile. Each bullet kills the first **2 zombies** on its way (armored too), then it is gone. No ammo spent. Boss 1.25% per bullet (25% for all 20). [provisional] Not immortal, no slow motion, no spread. The other ults ignore the aim; `movement.ts` lets this one follow it.
- [decided] Each character uses its own model in the run, lobby, showcase and head portrait (`CharacterDef.model`, lobby clips per model in `LOBBY_ANIMATIONS`). With `?debug=1` every available character counts as owned, without coins and without writing the save.

Design notes (suggestions, not decided yet):

- A character's bonus uses the same `Effect` system with `requiresTag` as cards.
- Each character gets a starting weapon of their type, and a higher weight (~1.5x) in the Mystery Box roll for their type, so the random box doesn't punish specialists.
- Melee weapons need a new weapon type (automatic area attack or short strike on the nearest enemy). Extra scope: comes after the Mystery Box.
- ~~Characters are **unlocks** (e.g. defeat a boss in Story, Reward Crate), never purchased power.~~ Changed by the user (2026-12-06): characters are **unlocked with wallet coins** (see "Characters" under "Lobby").
- v1: only 1 character.

```ts
type Character = {
  id: string
  startingWeapon: string
  passives: Effect[] // e.g. { stat: 'fireRate', op: 'increased', value: 0.05, requiresTag: 'rifle' }
}
```

## Bosses

Overall status: [provisional] first boss in test (user, 2026-12-08). Models and sizes in `MODELS.md` "Bosses".

- [provisional] **Boss rounds every 10 rounds** (10, 20, 30...), test value (`bossEvery` in `data/rounds.ts`). A boss round is a normal round plus one boss, spawned first; it counts toward the round total, so the round ends when the boss and the zombies are dead.
- [provisional] **Zombie Brute** (`boss_brute`), the first boss. All numbers are test values in `data/enemies.ts`:
  - **100 HP** at round 10, **+50 HP** every boss round (150 at 20, 200 at 30, ..., `fixedHp` + `hpPerBossRound` in `data/enemies.ts`; ignores regular zombie HP scaling and armor cards). Slowest enemy; radius ~0.85 m. No contact damage: it only hurts with its attacks.
  - **Rock throw** when the player is far: rips a boulder from the ground and throws it at where the player stands at release (frame 31). A hit takes **50 HP**.
  - **Slam ("porradão")** when the player is close: both fists down (impact at frame 20). A hit takes **60 HP**.
  - Takes much less melee knockback than zombies.
- [provisional] **Which boss comes** (user, 2026-12-09): on each boss round one boss is drawn with the seeded RNG when the round starts (`RoundState.bossKind`). The Werewolf has a **10% chance by day** and **60% by night** (`dayChance` / `nightChance` in `data/enemies.ts`, night per `isNight`); otherwise the Brute.
- [provisional] **Werewolf** (`boss_werewolf`, user 2026-12-09). Test values in `data/enemies.ts`:
  - Same HP rule as the Brute (100 at round 10, +50 every boss round). **Fastest enemy** (1.6x the walker, still slower than the player). No contact damage.
  - **Howl entrance:** when it spawns it stands still and howls (`howl` clip, 2.33 s) before it hunts or attacks.
  - **Claw combo** when close: fast 1-2 slash, **25 HP per hit** (frames 7 and 15), so up to **50 HP** if both land. The clip plays at **1.35x** (`clawSpeed`, ~0.8 s per combo) and the next combo starts after only **0.12 s** (user 2026-12-09: glued to him he must keep hitting). Within 3.5 m both bosses face the player instead of the way collisions push them.
  - **Big Bad Wolf breath** (inspired by Little Red Riding Hood) when farther: inhales, then blows a gale **up to 10 m** in a cone in front of it (frames 16-36). It turns to the player while inhaling, then the aim locks ~0.2 s before the gale (dodge window). Hits once per blow for **30 HP**; walls do not stop it. Placeholder VFX: a flat translucent cone.
  - Takes much less melee knockback, like the Brute.
- [provisional] **Ranged and melee cooldowns are separate** for both bosses (user 2026-12-09): after a throw or a breath only the ranged attack waits its cooldown (`Enemy.rangedCooldown`); if the player comes close, the slam / claws start at once.
- [provisional] **Attack warnings and feedback** (user, 2026-12-09), visual only (`render/bossView.ts`, `ui/hud.ts`), never gameplay state:
  - **Ranged attacks are telegraphed on the ground** in red while they charge: the brute's throw shows a lane (1 m wide, `throwMaxRange` long) that follows the aim until the rock leaves the hands; the werewolf's breath shows the exact hit cone (10 m) during the inhale. An inner part fills up and pulses faster near the shot.
  - **Brute slam ("porradão") makes the ground tremble:** at impact a dust shock ring spreads on the ground and the camera shakes (full within 6 m, fading to nothing at 22 m).
  - **Werewolf claw marks:** each claw hit that reaches the player shows three **white** slash marks in the world, between the werewolf and the player (closer to the player), popping in and fading in ~0.45 s; the second hit is turned (other paw). Not on the screen/HUD (user, 2026-12-09).
- [provisional] **Mage** (`boss_mage`, user 2026-12-09). Comes **with the rain**: a boss round that rains (20%, see "Weather") always brings the Mage; otherwise the Werewolf/Brute rule applies (so the Werewolf's 10%/60% now counts the rounds without rain). It also rains while any Mage is alive (e.g. spawned from the DEV panel). Test values in `data/enemies.ts` (`mage`):
  - Same HP rule as the other bosses (100 at round 10, +50 every boss round). Slower than a walker (0.9x); a ranged caster that stops chasing ~4 m from the player (`keepDistance`).
  - **Lightning** when the player is within **6 m** (was 5 m; user 2026-12-09): a channel of auto-aimed bolts ("aimbot"), **one every second, 10 HP each, 5 bolts = up to 50 HP in 5 s** (at 0.5, 1.5, 2.5, 3.5 and 4.5 s, inside the 5 s `beam` clip's active window, frames 10-108). If the player **leaves the 6 m range** (or hides) the channel **breaks** at once and the cooldown starts (user 2026-12-09). Cooldown **1 s** (was 5 s: with the player close the mage stood still too long; user 2026-12-09). Look: one continuous, crackling **white** beam from the staff tip to the player for the whole active window ("ziiiip", user 2026-12-09), not separate shots; the damage still lands once per second.
  - **Lightning orb** when farther (6-16 m): thrown like the brute's rock (release at frame 23), **60 HP** on hit, stopped by walls, with the same red lane warning on the ground. Own ranged cooldown (3.5 s), separate from the lightning.
- [open] Which key each boss drops and their rewards (skin + special card in Story).

## Cards and build

**Dropped (user 2026-12-21):** XP and picking 1 of 3 cards during the run. The box, the shop, the deck, the weapon mods and the ults already make each run different. The rules below and the card odds in "Rarity and difficulty" are only kept as a record: do not build them. The cards in the game are the deck (see "Deck cards").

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
- [decided] **Snow map "Gelo"** (user 2026-12-17, `snow_base`, see MAPS.md): the Forest layout covered in snow. The trees are the same, a little white; the bushes become snow mounds that hide the player; the base gets snow details; an igloo in the north-east grove (the user wanted it in the forest, not in the middle) and a snowman with a shovel in the south-east grove. Second card of the mode screen (`menuMaps` id `snow`). [provisional] look: soft blue-white snow, light snowfall always on, the boss rain becomes a heavy snowfall, no fireflies (`MapDef.theme`, `data/dayNight.ts SNOW_LOOK`, `data/weather.ts SNOWFALL`).
- [decided] **Slippery ice** (user 2026-12-18, `systems/movement.ts`, `MapDef.ice`): on a frozen lake the player **and the zombies** (bosses too) slide on alone until they reach the snow (`systems/ice.ts`). [provisional] They step in at walking speed, ease down to a slow glide (`ICE_SPEED` 40% of their walking speed) and never stop by themselves. Player speeds (user): **2.4 m/s** gliding without input, up to **4 m/s** while walking the way he slides (`ICE_WALK_SPEED`); zombies stay at the glide speed; the stick, or the zombie's chase, only bends the slide (`ICE_STEER` 1.2/s). Aiming, shooting and attacks work as usual. Ally bots walk on it normally. The legs stop and the body wobbles while sliding.
- [decided] **Map selection:** JOGAR plays the map picked on the mode screen (`main.ts pickedMap`). A game plays one map: picking another disposes it (loop, renderer and WebGL context, window listeners) and builds a new one on a fresh canvas. Map files load on the first JOGAR on that map and stay cached.
- [open] The other 3 maps: layout, theme, models.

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

## End of run

- [decided] (user 2026-12-21, full screen since 2026-12-22) **End screen** (`ui/runSummary.ts`, opened by `finishRun` in `game.ts`) when the player dies (after the fall, 3.25 s), when the time runs out, and when they choose "Voltar ao lobby" in the pause menu, which ends the run. "Recomeçar" in the pause skips it.
- [decided] **Layout:** the whole screen, dark and see-through, so the map and the zombies show behind. Top left: "Fim de jogo", how it ended and the difficulty; under it, centered on the screen, the tiles (record, round, zombies killed). Bottom right: "Voltar ao lobby" and "Jogar de novo". The HUD is hidden (`.run-ended`).
- [decided] (user sketch 2026-12-22) **Rewards under the tiles** (`ui/runRewards.ts`), two columns. Left: a card per loadout slot (icon, name, level, XP earned, bar that fills from before to after the run). Right: the crate picture with its name and, under a line, the XP bar, which is the progress to the next crate. On phones (height under 520 px) the tiles move up beside the title so everything fits.
- [decided] The weapon XP shown is the real one already banked (`XP_PER_KILL` per kill, any round). A slot that held more than one weapon shows the one with the most kills.
- [open] **Weapon XP by round:** the higher the round reached, the more XP the weapons should earn (user). Not applied yet; suggested: +5% per round.
- [decided] (user 2026-12-22) **Two kinds of XP fill the crate bar, one after the other:** first the zombies killed, then the rounds. Each time the bar gets full the crate evolves into the next one (pop + flash of its color) and the bar starts again. The XP that is counting is lit in gold.
- [provisional] **Crate XP:** 1 per zombie killed + 10 per round reached; common 0, uncommon 700, epic 2250, legendary 5300 (`data/runReward.ts`, about rounds 19, 40 and 65 on normal; sooner on harder ones, which have more zombies). The user has not settled the progression yet. The panel shows the coins and gems inside; the items are a surprise.
- [decided] (user 2026-12-22) **Mythic crate only on hard and ultra**, for who reaches **round 100** (thinking of Rush, which has 100 rounds). On easy and normal the best crate is the legendary. Its XP comes from the zombie count of the difficulty (`crateTiers`), so changing the counts keeps it at round 100.
- [decided] (user 2026-12-22) The run's rewards get their **own crates**, not the store chests: the map's wooden crate with colored edges, 5 colors (gray, green, purple, yellow, red-orange), opened in the lobby with the same animation as the store chests. Models done (MODELS.md "end-of-run reward crates") and shown on the end screen as pictures (`ui/crateIcons/`).
- [decided] (user 2026-12-24) **The crate opens by itself in the lobby** (`meta/runCrate.ts`, `ui/lobby/lobby.ts`), with the store's opening screen. Crates wait in the save (`pendingCrates`), so "Jogar de novo" piles them up and they open one after the other, also after closing the app. "Recomeçar" in the pause keeps the crate too. The content is rolled when it opens and granted in one write.
- [decided] (user 2026-12-24) **Coins:** 1 per 5 crate XP. **Gems:** 1 per 80 zombies killed, much rarer than coins (rounds do not count). On normal, reaching round 20 = 142 coins and 6 gems.
- [decided] (user 2026-12-24) **Items:** weapons and deck cards. **Weapon skins** come later here (the store's chests already give them). **Never character skins.**
- [provisional] **Amounts:** 1 / 2 / 3 / 4 / 5 items (common..mythic crate). Odds per item are the store's ("Crate drop rates"); the mythic crate is 45% epic, 35% legendary, 20% mythic, one mythic at most. A roll that has weapons and cards gives each half of the time; weapons are always common items. An item already owned becomes 10 / 25 / 50 / 100 / 250 / 500 coins (common..mythic).
- [decided] (user 2026-12-24) **A repeated mythic also gives a few gems** ([provisional] 20, `DUPLICATE_GEMS`); common to epic give only coins. The user did not mention legendary: only coins for now. Weapon skins will follow the same rule when they exist.
- [provisional] **Minimum of 100 crate XP** (about round 5 on normal): a shorter run gives no crate, so entering and leaving is worth nothing.
- [open] The user described the crate as a better *chance* of a high one. Today the points pick it directly; decide whether to roll it when crates are really given.
- [decided] **Zombies after the end:** they wander as when the player hides in a bush, from the moment of death and behind the screen (`systems/aftermath.ts`). Bosses finish their attack, shots finish their flight, nothing deals damage, nothing spawns, and the numbers do not change. It runs outside the log: `stepWorld` still freezes a failed run, and "Copiar run" uses the state when it ended.
- [decided] **Record:** the highest round reached, one per difficulty, shared by the maps. Save **v10**: `bestRounds` (`meta/records.ts`), kept on the device.
- [provisional] The record is saved as soon as a round starts, so closing the app loses nothing. Debug runs and replays do not save it.
- [open] Final reward: it changes with the difficulty (user), amounts not decided.

## Modes and rewards

- **Story:** missions and bosses. Defeating a boss gives their skin + a special card. Also coins and crates, same idea as Rush with its own rewards.
- **Rush (100 rounds):** coins + a store Reward Crate, the best one at ~1% chance (provisional). Suggestion: crate tier depends on the result (difficulty, round reached), and the 1% applies only to the rarest item inside it. [open: in-run rarity table in Rush; suggestion: fixed, up to `legendary`]
- **Infinity:** difficulty choice, the rarity ramp above, ranking per difficulty. The Reward Crate gets more special the further you go.

### Reward Crate (store)

- [decided] Defines what the player **unlocks**: cards, weapons, skins, characters. Meta-progression is unlocks only, never permanent power — **except weapon mods** (user 2026-12-17: mods bought on the weapon track are permanent power, limited to 5 per weapon; see "Weapon mods").
- [decided] A duplicate of something the player already owns becomes coins (and a few gems when mythic, see "End of run").
- [provisional] Pity: see "Crate drop rates" below.
- [idea] Show the odds on the crate.
- v1: no real money, only in-game coins.

### Crate drop rates

[provisional] Defined with the user on 2026-12-07; numbers are guesses until tested. The table applies **per item** (each item of a crate rolls it independently), for the 4 store crates (comum, incomum, épico, lendário). Each crate has a **floor**: it never gives a rarity below its own (the legendary crate is the exception: its floor is epic, changed by the user on 2026-12-07 from 90% legendary to 55% epic / 35% legendary / 10% mythic). **At most one mythic per crate** (`MAX_MYTHIC_PER_CHEST`): after one, the remaining items roll without mythic. The CHANCES box only lists each rarity with its % (no item kinds, no per-item note). Each step up is 2-4x rarer than the one below.

| Crate | Common | Uncommon | Rare | Epic | Legendary | Mythic |
|---|---|---|---|---|---|---|
| Comum | 55% | 28% | 12% | 4% | 0.9% | 0.1% |
| Incomum | - | 60% | 27% | 10% | 2.6% | 0.4% |
| Épico | - | - | - | 75% | 22% | 3% |
| Lendário | - | - | - | 55% | 35% | 10% |

- **Pity:** Legendary guaranteed after **40** openings without one; Mythic guaranteed after **120** openings without one. Counters are **per crate type**, saved in the profile, and reset when that rarity drops (a Mythic also resets the Legendary counter). Only applies to crates that can roll that rarity. **Pity is not implemented yet** (needs a save version).
- **Duplicates** become coins (see above), scaled by rarity; a mythic one also gives a few gems.
- **Odds shown** on each crate (the table above).
- The roll uses the seeded RNG from `core/` (never `Math.random`), so the rates can be checked with `bun test` over many rolls.
- Values live in `src/data/store.ts` (not `data/crates.ts`), never in systems.
- [decided] **Rarity names (resolved):** unified `ItemRarity` in `src/data/store.ts` (`common`, `uncommon`, `rare`, `epic`, `legendary`, `mythic`). Card rarities (`Rarity` in `data/box.ts`) map 1:1 by name; skins only exist in `common`, `uncommon`, `epic`, `legendary` (`SKIN_RARITIES`); weapons are always `common` (user 2026-12-24).

## Future (outside v1)

- [idea] Co-op with friends: Go server + WebSocket.
- [idea] Ranking of who got furthest, validated by replay (seed + inputs).
- [decided] Skins are cosmetic only. Paid cards with power in the future: try to keep it as level as possible between buyers and non-buyers.
- [idea] Marketplace, if it exists, cosmetics only. Cards are not tradable items (the deck cards are owned, see "Deck cards" under "Arsenal").
- Crates paid with real money have their own rules (including in Brazil). Check before any monetization.

## Testing and debug tools (part of the game from the start)

- [decided] `?debug=1` turns on an overlay: FPS (avg/min), sim and render ms, draw calls, triangles, entities, round, HP/shield/coins.
- [decided] **Dev panel** (`?debug=1`, "DEV" button): jump to round N, kill all, spawn zombies, god mode, infinite ammo (no reload), heal, coins, potions, game speed (0.5x/1x/2x/5x), bot that plays by itself, performance test, copy/paste run, **equip a weapon** (pistol, rifle, SMG, shotgun, sniper, knife, katana, axe), **end the round**, **infinite time** ("Tempo: parado", `freeze:1`: the round and intermission clocks stop, the game keeps running; in the run like any dev command), sky day/night. The overlay also shows the player position (`pos x z`) to place things on the map. Later: give card X at tier Y.
- [decided] **Everything that changes the game goes through the input** (`InputState`), dev commands included (`systems/dev.ts`). So the input log is the whole run and replays are exact.
- [decided] **"Copy run"** (pause menu for everyone, dev panel in debug): copies a short summary + seed + input log (only changes, quantized) + build + checksum + invariant problems + recent JS errors. Pasting it in a chat reproduces the run: `bun run replay run.txt` (headless) or "Paste run" in the dev panel (in the browser).
- [decided] **Bug hunting:** invariants (`core/invariants.ts`) checked every 30 ticks in debug (red toast + included in the run), JS error capture, and a headless soak test (`bun run soak`: bot + random commands, invariants every step, failing runs saved to `runs/`).
- [decided] **Performance test** (dev panel): god + bot + a full horde (`maxAlive`, 50) for 30 s, reports avg/min/1%-low FPS, sim/render ms and draw calls. Target: 60 fps with 50 zombies on a mid-range phone.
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

## First public build

Goal set by the user on 2026-12-21: release a first build and start showing the game. The gameplay is mostly settled. The settings and end screens are the user's picks; the rest and the order are [provisional].

1. **End-of-run screen:** built, with the record (see "End of run"). The run's crate opens in the lobby and pays coins, gems, weapons and cards.
2. **Settings screen:** graphics quality, vibration, auto-shoot, reload (automatic or by hand; `autoReload` option of `createGame`); volume once there is sound.
3. **Sound:** the game has none.
4. **Hide what is not ready:** store, friends, ranking, chat, the "+" buttons.
5. **Real phone test:** performance and controls.
6. **Publishing:** app icon and splash (still the Capacitor defaults), signed build, privacy policy, store page.

After the release: Story and Rush, more maps, skins and the store.

## Planned phases

Status on 2026-12-21, in brackets. Now: phases 6 and 7.

1. **Milestone 1 (functional game):** 3D scene with tilted top-down camera, player (capsule) with virtual joystick, auto-shoot, zombies (placeholders) coming from off-screen, health and damage, death and restart. Debug overlay and dev panel. Running in the browser in mobile mode and on phone/emulator. No menus, no cards. Criteria: 60 fps with ~100 zombies on a mid-range phone, `core/` testable with `bun test`. [built; the test on a real phone is pending, now with 50 zombies]
2. Rounds and spawn director. [done, with bosses every 10 rounds]
2.5. **Shop** (after player health): weapon upgrades, potions for the waves, character training. See "Shop" under Gameplay. [done; some items still "coming soon"]
3. Cards and modifiers (5 slots, tiers, level up). [done: deck of 5 cards and weapon mods; in-run level-up dropped by the user]
4. Mystery Box and 2 weapon slots. [done, with 3 slots: primary, secondary, melee]
5. Characters. [done: 7 playable, each with an ult]
6. Modes (Story, Rush, Infinity) and difficulties. [**now**: Infinity and the 4 difficulties done, 2 of 5 maps; Story and Rush locked]
7. Meta: save, store, Reward Crates, skins. [**now**: save, wallet, unlocking characters, weapons, cards and weapon mods, and the run's crate done; the store's chests also give weapons, cards and weapon skins; the skins have no looks yet]
8. Real 3D models and visual polish. [ongoing: characters, zombies, bosses, weapons and 2 maps have real models]
