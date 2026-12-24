import type { SessionInfo } from '../../shared/types.ts'

const KEY = 'mathrush.session'
const NAME_KEY = 'mathrush.name'

function readStore(kind: 'local' | 'session', key: string): string | null {
  try {
    const store = kind === 'local' ? localStorage : sessionStorage
    return store.getItem(key)
  } catch {
    // Private mode, blocked storage, or embedded browsers can deny access.
    return null
  }
}

function writeStore(kind: 'local' | 'session', key: string, value: string): void {
  try {
    const store = kind === 'local' ? localStorage : sessionStorage
    store.setItem(key, value)
  } catch {
    // Keep playing in memory when the browser refuses to persist.
  }
}

function removeStore(kind: 'local' | 'session', key: string): void {
  try {
    const store = kind === 'local' ? localStorage : sessionStorage
    store.removeItem(key)
  } catch {
    // Ignore storage failures.
  }
}

export function saveSession(session: SessionInfo): void {
  writeStore('session', KEY, JSON.stringify(session))
}

export function loadSession(): SessionInfo | null {
  const raw = readStore('session', KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as SessionInfo
  } catch {
    return null
  }
}

export function clearSession(): void {
  removeStore('session', KEY)
}

export function saveName(name: string): void {
  writeStore('local', NAME_KEY, name)
}

export function loadName(): string {
  return readStore('local', NAME_KEY) ?? ''
}
