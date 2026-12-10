# Zombie Survivors-like (working title)

Mobile game: survivors-like with auto-shoot, CoD Zombies-style rounds, a weapon Mystery Box, cards as upgrades, 3D with a tilted top-down camera. Android first, offline in v1.

The full memory of ideas and decisions is in `DESIGN.md`. The 3D model standard (template, rig, animations, weapons, export) is in `MODELS.md`: read it before touching any model. The map standard (scale, axes, spawn empties, collision, export) is in `MAPS.md`. Before implementing any system, read its relevant section.

## Current phase

**Milestone 1** (see "Planned phases" in `DESIGN.md`), with **phase 2 (rounds)**, a first **shop** and the **start map** (`start_base` = Forest: destructible base, doors, turrets, hiding in trees) brought forward at the user's request, plus the character models (trooper, walker and knight zombies) and the **5 weapons (pistol, rifle, SMG, shotgun, sniper) with ammo and manual reload** plus **melee weapons (knife, katana, axe) with an arc hit and knockback**. plus the **loadout with a weapon bar (primary, secondary, melee; COD Mobile style)**, plus the **AUTO on/off switch with manual fire** (Brawl Stars style on mobile). plus the **mobile-first UI** (fixed aim stick with the action arc, info over the player, full-screen shop; branch `ui/celular`), plus the Mystery Box with keys, the day/night cycle and the **Lobby 1.0** (brought forward at the user's request: Brawl Stars-style first screen with the 3D soldier on a platform, name and wallet saved in IndexedDB, placeholders for the future menus; see "Lobby" in `DESIGN.md`), plus the **Arsenal** (brought forward at the user's request: the lobby screen that equips the primary, secondary and melee slots, saved in IndexedDB and recorded in the input log as `SURVIVOR-RUN v5`; see "Arsenal" in `DESIGN.md`), plus the **deck cards** (brought forward at the user's request: the Arsenal CARTAS tab equips 5 owned cards that change the run, save v4, `SURVIVOR-RUN v6`; see "Deck cards" in `DESIGN.md`), plus the **store UI** (Loja: daily skins renewed at 21:00 and Reward Crates, silhouettes only, buying "Em breve"; see "Store" in `DESIGN.md`). Next: more secondaries and a real slot field in `data/weapons.ts` (deferred by the user until the lobby works), then more gameplay changes, then unlocking weapons (lobby / box every 10 rounds). Milestone 1 tools are in (dev panel, copy run/replay, soak, perf test, pause). Still pending to close Milestone 1: the performance result on a real mid-range phone (60 fps with 50 zombies, the alive cap since 2026-12-09). Update this line when the phase changes.

## Stack and commands

- Bun + Vite + TypeScript + Three.js + Capacitor (Android).
- Always `bun`, `bun add`, `bunx`. Never npm.
- Code identifiers and files in English. The user chats in Portuguese: reply in Portuguese in chat, but keep files and code in English.
- `bun test` for tests. Run typecheck before calling a phase done.
- `bun run soak [seeds] [minutes]`: bot + random commands with invariants every step. Run it after changing gameplay systems.
- `bun run import-map <id>`: after the user re-exports a map `.glb`, regenerates `src/data/maps/<id>.gen.ts` (see `MAPS.md`).
- A run pasted by the user ("SURVIVOR-RUN v1/v2 ..."): save it to `runs/<name>.txt` and run `bun run replay runs/<name>.txt` to reproduce it headless (final state, checksum, first invariant failure).

## Determinism (needed for replays)

- Anything that changes the game goes through `InputState` (including dev/cheat commands, `systems/dev.ts`). Never mutate the world from the UI.
- Inputs are quantized (`quantizeInput`) before the simulation sees them; the recorder logs what was simulated.
- New world state must be reset in `resetWorld` (otherwise "play again" leaks state and replays diverge).

## Rules

- `core/` is pure simulation (no Three, no DOM), fixed 60 Hz timestep, seeded RNG. No `Math.random` in core.
- Content and balancing live in `data/`, never hardcoded in systems.
- No allocation inside the loop; object pooling; collision with a spatial hash.
- Menus and HUD in DOM/CSS. World in Three.js. 2D logic on the (x, z) plane.
- Start with placeholders (capsules/cubes). Don't spend time on 3D art before the loop is fun.

## How to work

- **Before implementing any prompt, check the branch first.** Run `git branch --show-current` (and `git status`), tell the user which branch you are on, and ask whether the work goes on that branch or on `main` (or a new branch). Do not edit anything until the user answers. This applies to every new request, even small ones.
- Only implement what belongs to the current phase. Don't build features from future phases.
- Decisions in `DESIGN.md` don't change without asking. If the user brings a new idea, record it in `DESIGN.md` with a status before implementing it.
- Test in the browser in mobile mode and, when closing the phase, on a real phone.
