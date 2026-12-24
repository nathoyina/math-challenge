export type Operation = 'add' | 'sub' | 'mul' | 'div'
export type Difficulty = 'easy' | 'medium' | 'hard'
export type RoomPhase = 'lobby' | 'countdown' | 'question' | 'reveal' | 'finished'

export const OPERATIONS: Operation[] = ['add', 'sub', 'mul', 'div']
export const MAX_PLAYERS = 5
export const DEFAULT_SECONDS = 20
export const RENAME_SECONDS = 30

export const DEFAULT_SETTINGS: RoomSettings = {
  operations: ['add', 'sub', 'mul', 'div'],
  difficulty: 'easy',
  questionCount: 10,
}

export interface RoomSettings {
  operations: Operation[]
  difficulty: Difficulty
  questionCount: number
}

export interface PlayerPublic {
  id: string
  name: string
  score: number
  connected: boolean
  isHost: boolean
  answered: boolean
  lastCorrect: boolean | null
  lastPoints: number
  lastTimeMs: number | null
}

export type QuestionLayout = 'inline' | 'algorithm'

export function questionSeconds(layout: QuestionLayout): number {
  return layout === 'algorithm' ? RENAME_SECONDS : DEFAULT_SECONDS
}

export interface AnswerPayload {
  answer: number
  marks?: Array<number | null>
  digits?: Array<number | null>
}

export interface QuestionPublic {
  index: number
  total: number
  prompt: string
  operation: Operation
  layout: QuestionLayout
  left: number
  right: number
  endsAt: number
  durationMs: number
}

export interface RevealPublic {
  answer: number
  prompt: string
  layout: QuestionLayout
  left: number
  right: number
  operation: Operation
}

export interface RoomPublic {
  code: string
  phase: RoomPhase
  settings: RoomSettings
  players: PlayerPublic[]
  question: QuestionPublic | null
  reveal: RevealPublic | null
  countdownEndsAt: number | null
  serverNow: number
}

export interface SessionInfo {
  playerId: string
  token: string
  code: string
}

export const OPERATION_LABELS: Record<Operation, string> = {
  add: 'Addition',
  sub: 'Subtraction',
  mul: 'Multiplication',
  div: 'Division',
}

export const OPERATION_SYMBOLS: Record<Operation, string> = {
  add: '+',
  sub: '−',
  mul: '×',
  div: '÷',
}
