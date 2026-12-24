import type { SessionInfo } from '../../shared/types.ts'

const KEY = 'mathrush.session'
const NAME_KEY = 'mathrush.name'

export function saveSession(session: SessionInfo): void {
  sessionStorage.setItem(KEY, JSON.stringify(session))
}

export function loadSession(): SessionInfo | null {
  const raw = sessionStorage.getItem(KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as SessionInfo
  } catch {
    return null
  }
}

export function clearSession(): void {
  sessionStorage.removeItem(KEY)
}

export function saveName(name: string): void {
  localStorage.setItem(NAME_KEY, name)
}

export function loadName(): string {
  return localStorage.getItem(NAME_KEY) ?? ''
}
