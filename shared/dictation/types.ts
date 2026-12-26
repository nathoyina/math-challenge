export type DictationMode = 'daily' | 'primary'

export interface DictationWord {
  id: string
  word: string
  pinyin: string
  meaning: string
  sentence: string
  sgLevel: string
  tier: number
}

export interface CharGrade {
  passed: boolean
  neatness: number | null
}

export interface WordResult {
  id: string
  word: string
  pinyin: string
  meaning: string
  sgLevel: string
  tier: number
  skipped: boolean
  correctChars: number
  totalChars: number
  charResults: boolean[]
  charNeatness: Array<number | null>
  score: number
  elapsedSec: number
}

export type MasteryBand = 'Failing' | 'Average' | 'Top'

export interface DictationSummary {
  coreScore: number
  bonusScore: number
  hasBonus: boolean
  bonusPassed: boolean
  baseTier: number
  modifier: MasteryBand | null
  finalGrade: string
  cnAge: string
  percentile: number
  masteryScore: number
  avgTime: number
  foundationPenalty: number
  speedPenalty: number
  skipPenalty: number
  stretchBonus: number
  q8Bonus: number
  neatness: number | null
}

export interface SurvivalWord {
  id: string
  text: string
  pinyin: string
  meaning: string
  sentence: string
  level: string
  tier: number
  charCount: number
}
