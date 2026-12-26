import { DICTATION_WORDS } from './words.ts'
import type { DictationMode, DictationWord } from './types.ts'

export const DICTATION_START = '2026-12-14'
export const LIVE_REPLAY_DAYS = 10

const PRIMARY_LEVELS = new Set(['K2', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6'])
const TIER_PAIRS: Array<[number, number]> = [[2, 3], [4, 5], [6, 7], [8, 9], [10, 11]]

export function sgtDate(now = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Singapore',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(now))
}

function dayIndex(dateStr: string): number {
  const [year, month, day] = dateStr.split('-').map(Number)
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000)
}

export function challengeNumber(dateStr: string): number {
  return dayIndex(dateStr) - dayIndex(DICTATION_START) + 1
}

export function shiftDate(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, day + days))
  const yyyy = next.getUTCFullYear()
  const mm = String(next.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(next.getUTCDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

export function msUntilNextSgtMidnight(now = Date.now()): number {
  const today = sgtDate(now)
  const tomorrow = shiftDate(today, 1)
  const midnight = Date.parse(`${tomorrow}T00:00:00+08:00`)
  return Math.max(0, midnight - now)
}

function hashSeed(text: string): number {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function mulberry32(seed: number): () => number {
  let state = seed || 1
  return () => {
    state |= 0
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pickOne<T>(items: T[], random: () => number): T | null {
  if (items.length === 0) return null
  return items[Math.floor(random() * items.length)] ?? null
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    const current = copy[i]
    copy[i] = copy[j] as T
    copy[j] = current as T
  }
  return copy
}

function wordsInTier(tier: number, bank = DICTATION_WORDS): DictationWord[] {
  return bank.filter((word) => word.tier === tier)
}

export interface DailyPuzzle {
  dateStr: string
  challengeNumber: number
  mode: DictationMode
  words: DictationWord[]
  bonusWord: DictationWord | null
}

export function buildDailyPuzzle(dateStr: string, mode: DictationMode = 'daily'): DailyPuzzle {
  const random = mulberry32(hashSeed(`dictation-${dateStr}${mode === 'primary' ? ':primary' : ''}`))
  if (mode === 'primary') {
    const pool = DICTATION_WORDS.filter((word) => word.tier >= 1 && word.tier <= 7 && PRIMARY_LEVELS.has(word.sgLevel))
    const used = new Set<string>()
    const ranges: Array<[number, number]> = [[1, 1], [1, 2], [2, 2], [3, 3], [4, 4], [5, 5], [6, 7]]
    const words: DictationWord[] = []
    for (const [low, high] of ranges) {
      const choices = pool.filter((word) => word.tier >= low && word.tier <= high && !used.has(word.id))
      const picked = pickOne(choices.length > 0 ? choices : pool.filter((word) => !used.has(word.id)), random)
      if (!picked) continue
      used.add(picked.id)
      words.push(picked)
    }
    return {
      dateStr,
      challengeNumber: challengeNumber(dateStr),
      mode,
      words,
      bonusWord: null,
    }
  }

  const first = pickOne(wordsInTier(1), random)
  const middle = TIER_PAIRS.map(([low, high]) => {
    const choices = DICTATION_WORDS.filter((word) => word.tier >= low && word.tier <= high)
    return pickOne(choices, random)
  }).filter((word): word is DictationWord => Boolean(word))
  const last = pickOne(wordsInTier(12), random)
  const core = [first, ...shuffle(middle, random), last].filter((word): word is DictationWord => Boolean(word))
  const bonusPool = DICTATION_WORDS.filter((word) => word.tier >= 13)
  const includeBonus = bonusPool.length > 0 && random() < 0.55
  const bonusWord = includeBonus ? pickOne(bonusPool, random) : null
  return {
    dateStr,
    challengeNumber: challengeNumber(dateStr),
    mode,
    words: bonusWord ? [...core, bonusWord] : core,
    bonusWord,
  }
}

export function findWord(id: string): DictationWord | undefined {
  return DICTATION_WORDS.find((word) => word.id === id)
}
