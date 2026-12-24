# Weapon upgrades (proposal)

[idea] Draft for the user to review. Every number is a guess.

**Every weapon class and the melee weapons: implemented** (2026-12-17, values [provisional], see "Weapon mods" in `DESIGN.md`): max 5 mods equipped per weapon, the extended mag and the drum are exclusive. Melee weapons: implemented too (5 items each, levels 10..50, max 3 equipped). Damage raised on the level 50 mods: knife thousand cuts x5, katana inferno x3, axe earthquake x2. Shotgun values as built: see "Weapon mods" in `DESIGN.md` (buckshot and dragon's breath were raised to x2 like the rifles).

Each firearm class has 10 mod slots on the existing weapon track (see "Weapon mods" in `DESIGN.md`): one every 5 levels, bought with coins. Melee weapons have only 5 (see "Melee weapons" below).

Levels 5-20 and 30-35 improve the basics. Levels **25, 40 and 50** give the class its identity.

## Rifles (assault rifle, AK-47, SCAR) — implemented

Identity: steady damage that pierces the horde.

| Level | Coins | Mod | Effect |
|---|---|---|---|
| 5 | 100 | Extended mag | +30% magazine |
| 10 | 200 | Laser sight | -40% spread, visible beam |
| 15 | 300 | Heavy ammo | 2x damage (was +25%) |
| 20 | 400 | Fast reload | -35% reload time |
| 25 | 500 | **Piercing rounds** | pierces 2 more zombies, ignores armor |
| 30 | 600 | Light trigger | +25% fire rate |
| 35 | 700 | Drum mag | magazine +100% total |
| 40 | 800 | **Marked target** | each hit on the same zombie adds +10% damage, up to +100% |
| 45 | 900 | Critical | 15% chance of 3x damage |
| 50 | 1000 | **Overload** | 4x damage (was 2x), every 10th shot is an explosive round |

## Shotguns (870, tactical, sawed-off) — implemented

Identity: fire first, then spreading fire, then explosions.

| Level | Coins | Mod | Effect |
|---|---|---|---|
| 5 | 100 | Extended tube | +3 shells |
| 10 | 200 | Choke | tighter pellets, longer range |
| 15 | 300 | Buckshot | +25% damage |
| 20 | 400 | Double load | loads 2 shells at a time |
| 25 | 500 | **Flaming shells** | zombies burn for 3 s, 4% of max HP per second |
| 30 | 600 | Brutal kick | much stronger knockback |
| 35 | 700 | Extra charge | +4 pellets per shot |
| 40 | 800 | **Wildfire** | burning zombies ignite the ones touching them |
| 45 | 900 | Explosive shells | one area explosion per shot |
| 50 | 1000 | **Dragon's breath** | cone of fire; zombies that die burning explode |

## SMGs (SMG, Uzi) — implemented

Identity: a huge number of bullets that bounce and chain.

| Level | Coins | Mod | Effect |
|---|---|---|---|
| 5 | 100 | Extended mag | magazine 25 -> 35 |
| 10 | 200 | Grip | -30% spread |
| 15 | 300 | Hollow points | +20% damage |
| 20 | 400 | Quick hands | -40% reload time |
| 25 | 500 | **Ricochet** | a bullet jumps to 1 more zombie |
| 30 | 600 | Turbo trigger | +30% fire rate |
| 35 | 700 | Drum mag | magazine 60 |
| 40 | 800 | **Frenzy** | kills add fire rate, up to +50%, lost after 2 s without a kill |
| 45 | 900 | Shock rounds | 10% chance to stun and arc to 3 zombies |
| 50 | 1000 | **Bullet storm** | magazine 80, ricochets 3 times, no reload for 5 s every 100 kills |

## Pistols (pistol, M1911, revolver) — implemented

Identity: precise shots with critical hits, a strong secondary.

| Level | Coins | Mod | Effect |
|---|---|---|---|
| 5 | 100 | Extended mag | +50% magazine |
| 10 | 200 | Red dot | -40% spread |
| 15 | 300 | Magnum ammo | +30% damage |
| 20 | 400 | Speed loader | -50% reload time |
| 25 | 500 | **Headhunter** | 25% chance of 3x damage |
| 30 | 600 | Hair trigger | +30% fire rate |
| 35 | 700 | Long barrel | pierces 1 more zombie, more range |
| 40 | 800 | **Execution** | instantly kills zombies below 15% HP |
| 45 | 900 | Chain shot | a critical hit jumps to 3 zombies |
| 50 | 1000 | **Akimbo** | two pistols: 2x bullets and magazine |

## Snipers (sniper, Springfield) — implemented

Identity: one shot that clears a whole line.

| Level | Coins | Mod | Effect |
|---|---|---|---|
| 5 | 100 | Extended mag | +3 rounds |
| 10 | 200 | Scope | +30% range |
| 15 | 300 | Heavy caliber | +35% damage |
| 20 | 400 | Smooth bolt | +25% fire rate |
| 25 | 500 | **Full penetration** | pierces the whole line, ignores armor |
| 30 | 600 | Fast reload | -35% reload time |
| 35 | 700 | Giant slayer | each hit also removes 5% of max HP (1% on bosses) |
| 40 | 800 | **Head burst** | a kill explodes in a small area |
| 45 | 900 | Critical | 30% chance of 3x damage |
| 50 | 1000 | **Railgun** | a beam through everything that leaves a burning trail |

## Mystery Box builds

Box weapons come with ready-made builds of these mods by rarity (common 1 mod ... mythic 5, the strongest build), several per rarity, rotating with the daily pool. Table in `src/data/boxBuilds.ts`, rules in DESIGN.md "Mystery Box".

## Melee weapons (knife, katana, axe, cutlass) — implemented

Only **5** abilities each, one every 10 levels. Each weapon has its own track.

### Knife: piercing and speed

| Level | Coins | Ability | Effect |
|---|---|---|---|
| 10 | 200 | **Piercing stab** | 30% chance the hit goes through to 2 zombies behind |
| 20 | 400 | Quick hands | +35% attack speed |
| 30 | 600 | **Bleed** | hit zombies lose 3% of max HP per second for 4 s |
| 40 | 800 | Critical | 25% chance of 3x damage |
| 50 | 1000 | **Thousand cuts** | every hit pierces the whole line; kills heal 1 HP |

### Katana: fire

| Level | Coins | Ability | Effect |
|---|---|---|---|
| 10 | 200 | **Flaming blade** | hits burn for 3 s, 4% of max HP per second |
| 20 | 400 | Long blade | wider arc and longer reach |
| 30 | 600 | **Wildfire** | burning zombies ignite the ones touching them |
| 40 | 800 | Fire wave | every 4th swing throws a wave of fire forward |
| 50 | 1000 | **Inferno** | 360-degree slash; zombies that die burning explode |

### Axe: brute force

| Level | Coins | Ability | Effect |
|---|---|---|---|
| 10 | 200 | **Heavy blow** | +50% knockback |
| 20 | 400 | Armor breaker | 2x damage against armored zombies |
| 30 | 600 | **Ground slam** | every 3rd hit damages and stuns in an area |
| 40 | 800 | Execution | instantly kills zombies below 20% HP |
| 50 | 1000 | **Earthquake** | every swing sends a shockwave that stuns the area |

### Cutlass: pirate (life steal and lightning)

| Level | Coins | Ability | Effect |
|---|---|---|---|
| 10 | 200 | **Life steal** | 15% chance to heal 2 HP on hit |
| 20 | 400 | Sharpened edge | 2x damage (raised from +30%) |
| 30 | 600 | **Shock** | 20% chance to arc lightning to 3 zombies |
| 40 | 800 | Momentum | each kill adds +5% attack speed, up to +50% |
| 50 | 1000 | **Ghost crew** (user 2026-12-21, replaces Pirate's fury) | each zombie hit by a swing has a 10% chance (user 2026-12-22; it was 15% per kill) to call 2 ghost pirates that chase zombies and kill them in one slash (bosses take the swing's damage). They stay 1.5 s and cannot come back for 15 s (user: strong but rare; 3 ghosts for 5 s cleared rounds alone); also 2x damage |

Pirate's fury (3 spinning slashes that kill everything within 3.5 m) left the cutlass and is now **Jack's ult** (`data/ults.ts`).

### Pickaxe: diamond, armor breaking and mining — implemented

[decided] (user 2026-12-24) Only 5 abilities, like the other melee weapons. [provisional] numbers: extra coins are worth 2 kills of the round; the cave-in also does half damage, like the axe's slam; each zombie hit throws up to 4 fragments (2.5 m, half damage). Coins and gems count only for zombies killed by the swing. A gem joins the run's crate (or goes straight to the wallet if the run was too short for one).

| Level | Coins | Ability | Effect |
|---|---|---|---|
| 10 | 200 | **Diamond tip** | +40% damage |
| 20 | 400 | **Ore vein** | 20% chance for a zombie to drop extra coins on death |
| 30 | 600 | **Armor piercer** | 3x damage against armored zombies |
| 40 | 800 | **Cave-in** | every 3rd hit cracks the ground and stuns zombies in the area |
| 50 | 1000 | **Diamond vein** | every hit shatters into fragments that hurt nearby zombies; each kill has a 1% chance to drop a gem |

Other ideas, not chosen: sparks (hits on armor set zombies on fire), dig (+3% damage per kill up to +60%, reset when hurt), dynamite (every 20 kills the next hit is a big explosion).

- [open] The axe also has "2x damage against armored zombies" (level 20). If the pickaxe owns armor breaking, drop it from the axe.

## Light machine gun (M60) — implemented

Magazine of **60** rounds. Identity: a huge magazine and spin-up (fire rate climbs while the trigger is held). No overheating.

| Level | Coins | Mod | Effect |
|---|---|---|---|
| 5 | 100 | Ammo belt | +50% magazine (60 -> 90) |
| 10 | 200 | Bipod | -50% spread while standing still |
| 15 | 300 | Heavy ammo | +25% damage |
| 20 | 400 | Double belt | +50% magazine (90 -> 135) |
| 25 | 500 | **Suppressing fire** | hit zombies are 30% slower for 1.5 s (bosses 15%) |
| 30 | 600 | Tactical reload | -35% reload time |
| 35 | 700 | **Tracer rounds** | every 5th bullet pierces 2 zombies and sets them on fire (3 s, 4% of max HP per second) |
| 40 | 800 | **Spin-up** | fire rate climbs up to +60% in 2.5 s of firing, back to normal 0.3 s after you stop |
| 45 | 900 | **Endless belt** | every 150 kills, 5 s without reloading |
| 50 | 1000 | **Burning barrel** | the stream of bullets leaves a line of fire on the ground (14 m, 2 s; same fire as the railgun) |

## Open points

- [open] These mods give permanent power, but `DESIGN.md` says meta-progression is unlocks only, never permanent power. That rule must change (or mods must be limited) before implementing.
- [open] Very hard difficulty: flat bonuses fall behind `hpGrowth`, so late-round strength depends on the % of max HP effects. Check their caps on bosses.
- [open] Performance: explosions, fire spread and chains need per-frame limits for large hordes, with pooled objects.
- [open] The weapon track has 10 slots every 5 levels today; melee would need 5 slots every 10 levels.
