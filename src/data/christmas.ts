/**
 * Christmas decorations on the pines of every map (user 2026-12-21). Looks only. They show up by
 * the date of the device, every year, and go away by themselves.
 */
export const CHRISTMAS = {
  /** First and last day of December, both included. */
  from: 10,
  to: 27,
} as const

export function isChristmas(date: Date): boolean {
  const day = date.getDate()
  return date.getMonth() === 11 && day >= CHRISTMAS.from && day <= CHRISTMAS.to
}
