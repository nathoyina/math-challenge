import {
  DEFAULT_SETTINGS,
  OPERATIONS,
  type Difficulty,
  type Operation,
  type RoomSettings,
} from './types.ts'

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard']
const QUESTION_COUNTS = [8, 10, 12, 15]

export function sanitizeSettings(input: Partial<RoomSettings> | undefined): RoomSettings {
  const operations = (input?.operations ?? DEFAULT_SETTINGS.operations).filter(
    (op): op is Operation => OPERATIONS.includes(op),
  )
  const uniqueOps = [...new Set(operations)]
  const difficulty = DIFFICULTIES.includes(input?.difficulty as Difficulty)
    ? (input!.difficulty as Difficulty)
    : DEFAULT_SETTINGS.difficulty
  const questionCount = QUESTION_COUNTS.includes(input?.questionCount ?? -1)
    ? input!.questionCount!
    : DEFAULT_SETTINGS.questionCount

  return {
    operations: uniqueOps.length > 0 ? uniqueOps : [...DEFAULT_SETTINGS.operations],
    difficulty,
    questionCount,
  }
}

export function sanitizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, 16)
}
