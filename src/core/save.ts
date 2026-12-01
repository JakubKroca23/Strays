/** Uložený postup: checkpoint, čas, dokončeno. Přežije reload. */

export interface Progress {
  checkpoint: string | null
  elapsed: number
  completed: boolean
}

const KEY = 'strays.progress.v1'

const EMPTY: Progress = { checkpoint: null, elapsed: 0, completed: false }

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...EMPTY }
    const parsed = JSON.parse(raw) as Partial<Progress>
    return {
      checkpoint: typeof parsed.checkpoint === 'string' ? parsed.checkpoint : null,
      elapsed: typeof parsed.elapsed === 'number' ? parsed.elapsed : 0,
      completed: parsed.completed === true,
    }
  } catch {
    return { ...EMPTY }
  }
}

export function saveProgress(progress: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress))
  } catch {
    // privátní režim — hra musí běžet i bez úložiště
  }
}

export function clearProgress(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignorovat
  }
}
