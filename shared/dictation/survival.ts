import { DICTATION_WORDS } from './words.ts'
import type { SurvivalWord } from './types.ts'

const TIME_BY_CHARS: Record<number, { base: number; floor1: number; floor2: number }> = {
  1: { base: 20, floor1: 8, floor2: 6 },
  2: { base: 25, floor1: 12, floor2: 8 },
  3: { base: 35, floor1: 18, floor2: 12 },
  4: { base: 60, floor1: 20, floor2: 15 },
}

export const SURVIVAL_COUNTDOWN_MS = 3500
export const SURVIVAL_REVEAL_MS = 900
export const SOLO_STARTING_LIVES = 2

export function charMultiplier(charCount: number): number {
  if (charCount >= 4) return 2
  if (charCount === 3) return 1.5
  return 1
}

export function waveTimeSeconds(wave: number, charCount: number, bonusTime: boolean): number {
  const chars = Math.max(1, Math.min(4, charCount || 2))
  const limits = TIME_BY_CHARS[chars] ?? TIME_BY_CHARS[2]
  const round = Math.max(1, wave)
  let seconds: number
  if (round <= 20) {
    const progress = (round - 1) / 19
    seconds = Math.round(limits.base - (limits.base - limits.floor1) * progress)
  } else if (round <= 35) {
    seconds = limits.floor1
  } else if (round < 40) {
    const progress = (round - 35) / 5
    seconds = Math.round(limits.floor1 - (limits.floor1 - limits.floor2) * progress)
  } else if (round <= 100) {
    seconds = limits.floor2
  } else {
    seconds = Math.max(1, limits.floor2 - chars)
  }
  if (bonusTime && round < 101) seconds += 3
  return seconds
}

export function meterCharge(remainingRatio: number, charCount: number, wave: number): number {
  const raw = (18 + Math.max(0, Math.min(1, remainingRatio)) * 32) * charMultiplier(charCount)
  const charged = wave >= 101 ? Math.max(1, Math.round(raw / 10)) : Math.max(1, Math.round(raw))
  return charged
}

export function paceTone(elapsedMs: number): 'blue' | 'green' | 'yellow' {
  if (elapsedMs < 10_000) return 'blue'
  if (elapsedMs <= 20_000) return 'green'
  return 'yellow'
}

function tierRange(wave: number): [number, number] {
  if (wave <= 1) return [1, 2]
  if (wave <= 3) return [2, 3]
  if (wave <= 6) return [3, 5]
  if (wave <= 10) return [5, 7]
  if (wave <= 13) return [7, 9]
  if (wave <= 17) return [9, 11]
  if (wave <= 40) return [12, 13]
  return [12, 14]
}

function pickTierBand(wave: number, random: () => number): [number, number] {
  const [low, high] = tierRange(wave)
  const roll = random()
  if (wave >= 18) {
    if (roll < 0.15) return [2, 10]
    const hardChance = wave > 40 ? 0.2 : 0.25
    return roll < 0.15 + hardChance ? [11, 11] : [low, high]
  }
  if (wave >= 4 && low > 2 && roll < 0.2) return [2, low - 1]
  return [low, high]
}

export function pickSurvivalWord(wave: number, usedIds: string[], random = Math.random): SurvivalWord {
  const used = new Set(usedIds)
  const maxTier = wave > 40 ? 14 : 13
  const pool = DICTATION_WORDS.filter((word) => word.tier >= 1 && word.tier <= maxTier)
  const [low, high] = pickTierBand(wave, random)
  let choices = pool.filter((word) => word.tier >= low && word.tier <= high && !used.has(word.id))
  if (choices.length === 0) {
    const [fallbackLow, fallbackHigh] = tierRange(wave)
    choices = pool.filter((word) => word.tier >= fallbackLow && word.tier <= fallbackHigh && !used.has(word.id))
  }
  if (choices.length === 0) choices = pool.filter((word) => !used.has(word.id))
  if (choices.length === 0) choices = pool
  const picked = choices[Math.floor(random() * choices.length)] ?? pool[0]
  return {
    id: picked.id,
    text: picked.word,
    pinyin: picked.pinyin,
    meaning: picked.meaning,
    sentence: picked.sentence,
    level: picked.sgLevel,
    tier: picked.tier,
    charCount: Array.from(picked.word).length,
  }
}
