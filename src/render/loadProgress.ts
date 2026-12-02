/** Download progress of one file (bytes so far / total; total 0 = unknown). */
export type FileProgress = (url: string, loaded: number, total: number) => void

/**
 * Sums the progress of several files into one fraction 0..1 (real bytes, for the loading bar).
 * A file counts only once its size is known; files that finished count as done.
 */
export function createProgress(onChange: (fraction: number) => void): {
  file: FileProgress
  expect(urls: readonly string[]): void
  done(url: string): void
} {
  const files = new Map<string, { loaded: number; total: number; done: boolean }>()
  const emit = () => {
    if (files.size === 0) return
    let sum = 0
    for (const f of files.values()) {
      sum += f.done ? 1 : f.total > 0 ? Math.min(1, f.loaded / f.total) : 0
    }
    onChange(sum / files.size)
  }
  return {
    expect(urls) {
      for (const u of urls) if (!files.has(u)) files.set(u, { loaded: 0, total: 0, done: false })
      emit()
    },
    file(url, loaded, total) {
      const f = files.get(url) ?? { loaded: 0, total: 0, done: false }
      f.loaded = loaded
      f.total = total
      files.set(url, f)
      emit()
    },
    done(url) {
      const f = files.get(url) ?? { loaded: 0, total: 0, done: false }
      f.done = true
      files.set(url, f)
      emit()
    },
  }
}

/** `GLTFLoader.loadAsync` progress callback for one file (no-op when not tracking). */
export function onFile(progress: FileProgress | undefined, url: string) {
  return progress ? (e: ProgressEvent) => progress(url, e.loaded, e.total) : undefined
}
