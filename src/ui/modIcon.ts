/** Mod icons rendered from art/weapons/mods.blend (see agents/MODELS.md "Mod icons"). */
const MOD_ICONS = import.meta.glob<string>('./modIcons/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** URL of a mod's icon ('' when its PNG is missing). */
export const modIconUrl = (id: string) => MOD_ICONS[`./modIcons/${id}.png`] ?? ''
