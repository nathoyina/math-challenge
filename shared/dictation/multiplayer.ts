import type { SurvivalWord } from './types.ts'

export const TX_MAX_PLAYERS = 10

export type TxPhase = 'lobby' | 'countdown' | 'writing' | 'reveal' | 'finished'
export type TxGameMode = 'ffa' | 'team'

export interface TxSettings {
  gameMode: TxGameMode
  startingLives: number
  maxLives: number
}

export const DEFAULT_TX_SETTINGS: TxSettings = {
  gameMode: 'ffa',
  startingLives: 3,
  maxLives: 5,
}

export interface TxPlayerPublic {
  id: string
  name: string
  connected: boolean
  isHost: boolean
  lives: number
  redLives: number
  goldLives: number
  recovery: number
  eliminated: boolean
  passedRound: boolean
  skippedRound: boolean
  roundsSurvived: number
}

export interface TxRoomPublic {
  code: string
  phase: TxPhase
  settings: TxSettings
  players: TxPlayerPublic[]
  round: number
  word: SurvivalWord | null
  endsAt: number | null
  durationMs: number
  serverNow: number
  waves: number
}

export interface TxSession {
  playerId: string
  token: string
  code: string
}

export interface TxBoardEntry {
  name: string
  waves: number
  mode: TxGameMode
  createdAt: number
}
