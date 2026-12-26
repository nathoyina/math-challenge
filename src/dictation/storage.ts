import type { DictationMode, DictationSummary, WordResult } from '../../shared/dictation/types.ts'

const THEME_KEY = 'dictation-theme'

export interface SavedRun {
  dateStr: string
  mode: DictationMode
  results: WordResult[]
  summary: DictationSummary
}

export function loadTheme(): 'dark' | 'paper' {
  try {
    return localStorage.getItem(THEME_KEY) === 'paper' ? 'paper' : 'dark'
  } catch {
    return 'dark'
  }
}

export function saveTheme(theme: 'dark' | 'paper'): void {
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // Ignore storage failures.
  }
}

function runKey(dateStr: string, mode: DictationMode): string {
  return `dictation-run-${mode}-${dateStr}`
}

export function loadRun(dateStr: string, mode: DictationMode): SavedRun | null {
  try {
    const raw = localStorage.getItem(runKey(dateStr, mode))
    if (!raw) return null
    return JSON.parse(raw) as SavedRun
  } catch {
    return null
  }
}

export function saveRun(run: SavedRun): void {
  try {
    localStorage.setItem(runKey(run.dateStr, run.mode), JSON.stringify(run))
  } catch {
    // Ignore storage failures.
  }
}

export function listSavedDates(mode: DictationMode): string[] {
  const dates: string[] = []
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      const prefix = `dictation-run-${mode}-`
      if (key?.startsWith(prefix)) dates.push(key.slice(prefix.length))
    }
  } catch {
    return []
  }
  return dates.sort()
}

export function loadSoloBest(): { waves: number; avgMs: number | null } {
  try {
    const waves = Number(localStorage.getItem('dictation-solo-best') || '0')
    const avg = Number(localStorage.getItem('dictation-solo-avg') || '')
    return {
      waves: Number.isFinite(waves) ? Math.max(0, Math.floor(waves)) : 0,
      avgMs: Number.isFinite(avg) && avg > 0 ? avg : null,
    }
  } catch {
    return { waves: 0, avgMs: null }
  }
}

export function saveSoloBest(waves: number, avgMs: number | null): void {
  try {
    const current = loadSoloBest()
    if (waves > current.waves || (waves === current.waves && avgMs != null && (current.avgMs == null || avgMs < current.avgMs))) {
      localStorage.setItem('dictation-solo-best', String(waves))
      if (avgMs != null) localStorage.setItem('dictation-solo-avg', String(Math.round(avgMs)))
    }
  } catch {
    // Ignore storage failures.
  }
}
