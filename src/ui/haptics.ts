/**
 * Short vibrations for touch feedback (Android browser / WebView; iOS ignores them).
 * Never throws: haptics are a nice-to-have.
 */
const vibrate = (pattern: number | number[]) => {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    // Not allowed here (no user gesture yet, or unsupported).
  }
}

export const haptics = {
  /** Took damage. */
  hit: () => vibrate(35),
  /** Reload finished, item bought, button confirmed. */
  tick: () => vibrate(12),
  /** Round cleared. */
  success: () => vibrate([20, 60, 30]),
}
