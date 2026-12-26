import type { DictationMode, DictationSummary, MasteryBand, WordResult } from './types.ts'

interface GradeRow {
  sgLevel: string
  cnAge: string
  percentiles: Record<MasteryBand, number>
}

export const GRADE_TABLE: Record<number, GradeRow> = {
  1: { sgLevel: 'K2', cnAge: '5', percentiles: { Failing: 1, Average: 2, Top: 3 } },
  2: { sgLevel: 'P1', cnAge: '6', percentiles: { Failing: 4, Average: 7, Top: 10 } },
  3: { sgLevel: 'P2', cnAge: '6–7', percentiles: { Failing: 13, Average: 17, Top: 20 } },
  4: { sgLevel: 'P3', cnAge: '7', percentiles: { Failing: 23, Average: 27, Top: 30 } },
  5: { sgLevel: 'P4', cnAge: '7–8', percentiles: { Failing: 33, Average: 37, Top: 40 } },
  6: { sgLevel: 'P5', cnAge: '8–9', percentiles: { Failing: 43, Average: 47, Top: 50 } },
  7: { sgLevel: 'P6', cnAge: '9', percentiles: { Failing: 53, Average: 57, Top: 60 } },
  8: { sgLevel: 'Sec 1', cnAge: '9–10', percentiles: { Failing: 63, Average: 67, Top: 70 } },
  9: { sgLevel: 'Sec 2', cnAge: '10', percentiles: { Failing: 73, Average: 77, Top: 80 } },
  10: { sgLevel: 'Sec 3', cnAge: '10–11', percentiles: { Failing: 83, Average: 87, Top: 90 } },
  11: { sgLevel: 'Sec 4 Express', cnAge: '11–12', percentiles: { Failing: 91, Average: 94, Top: 96 } },
  12: { sgLevel: 'Sec 4 Higher Chinese', cnAge: '12–13', percentiles: { Failing: 97, Average: 98.5, Top: 99.5 } },
}

const PRIMARY_PERCENTILES: Record<number, Record<MasteryBand, number>> = {
  2: { Failing: 6, Average: 12, Top: 18 },
  3: { Failing: 22, Average: 28, Top: 35 },
  4: { Failing: 40, Average: 48, Top: 55 },
  5: { Failing: 60, Average: 68, Top: 74 },
  6: { Failing: 78, Average: 84, Top: 89 },
  7: { Failing: 92, Average: 95, Top: 98 },
}

export function wordScore(correctChars: number, totalChars: number): number {
  if (!totalChars || correctChars <= 0) return 0
  return Math.round((100 / totalChars) * correctChars)
}

function bandFor(mastery: number): MasteryBand {
  if (mastery >= 85) return 'Top'
  if (mastery >= 60) return 'Average'
  return 'Failing'
}

function averageNeatness(results: WordResult[]): number | null {
  const values: number[] = []
  for (const result of results) {
    result.charNeatness.forEach((neatness, index) => {
      if (result.charResults[index] && typeof neatness === 'number') values.push(neatness)
    })
  }
  if (values.length === 0) return null
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
}

export function summarizeDictation(
  results: WordResult[],
  mode: DictationMode = 'daily',
): DictationSummary {
  const primary = mode === 'primary'
  const core = results.slice(0, 7)
  const bonus = results.length > 7 ? results[7] : null
  const coreScore = core.reduce((sum, result) => sum + result.score, 0)
  const bonusScore = bonus ? bonus.score : 0
  const bonusPassed = Boolean(bonus && bonus.correctChars === bonus.totalChars && !bonus.skipped)
  const fullPasses = core.filter((result) => result.correctChars === result.totalChars && !result.skipped)
  const neatness = averageNeatness(results)

  if (fullPasses.length === 0) {
    return {
      coreScore,
      bonusScore,
      hasBonus: Boolean(bonus),
      bonusPassed,
      baseTier: 0,
      modifier: null,
      finalGrade: primary ? 'Kindergarten' : 'Kindergarten Dropout',
      cnAge: primary ? '5' : '0',
      percentile: 0,
      masteryScore: 0,
      avgTime: 0,
      foundationPenalty: 0,
      speedPenalty: 0,
      skipPenalty: 0,
      stretchBonus: 0,
      q8Bonus: 0,
      neatness,
    }
  }

  const tieredPasses = fullPasses.filter((result) => result.tier >= 1 && result.tier <= 12)
  const hardestPass = tieredPasses.length > 0
    ? Math.max(...tieredPasses.map((result) => result.tier))
    : primary
      ? 2
      : 1

  let stretchCredit = 0
  for (const result of core) {
    if (result.tier <= 12 && result.tier > hardestPass && result.correctChars > 0 && result.correctChars < result.totalChars) {
      const ratio = result.correctChars / result.totalChars
      const weight = result.tier >= 8 ? 1.5 : 1
      stretchCredit += Math.min(1, ratio * weight)
    }
  }
  stretchCredit = Math.min(2, stretchCredit)

  const bonusBump = bonusPassed ? 1 : 0
  let gradeTier = hardestPass
  if (primary) {
    gradeTier = Math.max(2, Math.min(7, Math.round(hardestPass + stretchCredit + bonusBump)))
  } else if (hardestPass < 12) {
    gradeTier = Math.min(11, Math.round(hardestPass + stretchCredit + bonusBump))
  }

  let foundation = 0
  for (const result of core) {
    if (result.tier <= 12 && result.tier <= hardestPass && result.correctChars < result.totalChars) {
      foundation += 22 * (1 - result.correctChars / result.totalChars)
    }
  }
  foundation = Math.min(50, Math.round(foundation * 10) / 10)

  const skips = core.filter((result) => result.skipped).length
  const skipPenalty = skips >= 3 ? (skips - 2) * 12 : 0
  const avgTime = fullPasses.reduce((sum, result) => sum + result.elapsedSec, 0) / fullPasses.length
  const speedPenalty = avgTime > 10 ? Math.floor((avgTime - 10) / 5) * 5 : 0
  const stretchBonus = core.some((result) => result.tier <= 12 && result.tier > hardestPass && result.correctChars > 0) ? 10 : 0
  const q8Bonus = bonusPassed ? 15 : 0
  const masteryScore = Math.max(0, Math.min(100, Math.round(100 - foundation - speedPenalty - skipPenalty + stretchBonus + q8Bonus)))
  const modifier = bandFor(masteryScore)
  const row = GRADE_TABLE[gradeTier] ?? GRADE_TABLE[1]

  if (primary) {
    const topPrimary = gradeTier === 7 && modifier === 'Top'
    const perfect = coreScore === 700 && (!bonus || bonusPassed)
    const percentile = perfect
      ? 99.5
      : (PRIMARY_PERCENTILES[gradeTier]?.[modifier] ?? row.percentiles[modifier])
    return {
      coreScore,
      bonusScore,
      hasBonus: Boolean(bonus),
      bonusPassed,
      baseTier: gradeTier,
      modifier,
      finalGrade: topPrimary ? 'Top P6 / PSLE Ready' : `${modifier} ${row.sgLevel}`,
      cnAge: row.cnAge,
      percentile,
      masteryScore,
      avgTime: Math.round(avgTime * 10) / 10,
      foundationPenalty: Math.round(foundation),
      speedPenalty,
      skipPenalty,
      stretchBonus,
      q8Bonus,
      neatness,
    }
  }

  const teacher = coreScore === 700 && masteryScore === 100 && (!bonus || bonusPassed)
  return {
    coreScore,
    bonusScore,
    hasBonus: Boolean(bonus),
    bonusPassed,
    baseTier: gradeTier,
    modifier,
    finalGrade: teacher ? 'Chinese Teacher' : `${modifier} ${row.sgLevel}`,
    cnAge: teacher ? 'Native Chinese' : row.cnAge,
    percentile: teacher ? 99.9 : row.percentiles[modifier],
    masteryScore,
    avgTime: Math.round(avgTime * 10) / 10,
    foundationPenalty: Math.round(foundation),
    speedPenalty,
    skipPenalty,
    stretchBonus,
    q8Bonus,
    neatness,
  }
}

export function totalScore(summary: DictationSummary): number {
  return summary.coreScore + (summary.hasBonus ? summary.bonusScore : 0)
}
