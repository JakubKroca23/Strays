/** Uživatelská nastavení — přežijí reload, nezávisí na postupu ve hře. */

export type QualitySetting = 'auto' | 'low' | 'high'

export interface Settings {
  /** hlasitost 0..1 */
  volume: number
  /** násobek citlivosti kamery 0,3..2 */
  sensitivity: number
  quality: QualitySetting
}

export const DEFAULT_SETTINGS: Settings = {
  volume: 0.8,
  sensitivity: 1,
  quality: 'auto',
}

const KEY = 'strays.settings.v1'

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<Settings>
    return {
      volume: clampNumber(parsed.volume, 0, 1, DEFAULT_SETTINGS.volume),
      sensitivity: clampNumber(parsed.sensitivity, 0.3, 2, DEFAULT_SETTINGS.sensitivity),
      quality:
        parsed.quality === 'low' || parsed.quality === 'high' || parsed.quality === 'auto'
          ? parsed.quality
          : DEFAULT_SETTINGS.quality,
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // privátní režim — hra musí běžet i bez úložiště
  }
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}
