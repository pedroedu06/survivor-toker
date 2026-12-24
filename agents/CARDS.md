# Cards

Initial card set to implement. Rarity colors and chances: `RARITIES` in `src/data/box.ts`
(common 45%, rare 28%, epic 16%, legendary 8%, mythic 3%).

All values are [provisional].

## Common

- +10% damage
- +15% area damage with shotguns
- +5% fire rate with all weapons

## Rare

- +15% damage
- +20% area damage with shotguns
- +10% speed with melee weapons

## Epic

- +20% damage
- +25% area damage with shotguns
- +20% damage with melee weapons

## Legendary

- +25% damage
- +30% area damage with shotguns
- +20% damage with SMGs

## Mythic

- Ignore zombie armor: the extra health that armor gives a zombie is ignored.

Implemented in `src/data/cards.ts` (ids like `damage_common`, `ignore_armor_mythic`). The deck
(5 cards) is equipped in the Arsenal CARTAS tab; see "Deck cards" in `DESIGN.md`.

## [provisional] answers (change in DESIGN.md if the user decides otherwise)

- Same stat cards add up (+10% and +15% damage = +25%); cards in the deck are unique.
- "Damage" without a weapon type = every weapon.
- "Speed with melee weapons" = attack speed.
- "Area damage with shotguns" = blast damage.

## [open]

- Cards come from the run's crate; only `damage_common` is owned from the start (user 2026-12-24). Other sources (boss, store) are open.
