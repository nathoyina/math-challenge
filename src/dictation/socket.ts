import { getSocket } from '../lib/socket.ts'
import type { TxBoardEntry, TxRoomPublic, TxSession, TxSettings } from '../../shared/dictation/multiplayer.ts'

type Ack<T> = (result: T) => void
type RoomAck =
  | { ok: true; session: TxSession; room: TxRoomPublic }
  | { ok: false; error: string }

const ACK_TIMEOUT_MS = 8000

function emitAck(event: string, payload: unknown): Promise<RoomAck> {
  return new Promise((resolve) => {
    const socket = getSocket()
    let settled = false
    const finish = (result: RoomAck) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      socket.off('connect', onConnect)
      resolve(result)
    }
    const timer = window.setTimeout(() => {
      finish({ ok: false, error: 'Could not reach the game server. Check your connection and try again.' })
    }, ACK_TIMEOUT_MS)
    const send = () => {
      socket.emit(event, payload, ((result: RoomAck) => {
        if (!result || typeof result !== 'object' || !('ok' in result)) {
          finish({ ok: false, error: 'The server sent an unexpected reply. Try again.' })
          return
        }
        finish(result)
      }) as Ack<RoomAck>)
    }
    const onConnect = () => send()
    if (socket.connected) send()
    else socket.on('connect', onConnect)
  })
}

export function createDictationRoom(name: string, settings: TxSettings): Promise<RoomAck> {
  return emitAck('txCreate', { name, settings })
}

export function joinDictationRoom(name: string, code: string): Promise<RoomAck> {
  return emitAck('txJoin', { name, code })
}

export function reconnectDictationRoom(session: TxSession): Promise<RoomAck> {
  return emitAck('txReconnect', session)
}

export function updateDictationSettings(settings: Partial<TxSettings>): void {
  getSocket().emit('txSettings', settings)
}

export function startDictationMatch(): void {
  getSocket().emit('txStart')
}

export function passDictationRound(round: number, elapsedMs: number): void {
  getSocket().emit('txPass', { round, elapsedMs })
}

export function skipDictationRound(round: number): void {
  getSocket().emit('txSkip', { round })
}

export function cheerDictation(): void {
  getSocket().emit('txCheer')
}

export function againDictation(): void {
  getSocket().emit('txAgain')
}

export function leaveDictationRoom(): void {
  getSocket().emit('txLeave')
}

export function loadDictationBoard(): Promise<{ ffa: TxBoardEntry[]; team: TxBoardEntry[] }> {
  return new Promise((resolve) => {
    const socket = getSocket()
    const timer = window.setTimeout(() => resolve({ ffa: [], team: [] }), ACK_TIMEOUT_MS)
    const send = () => {
      socket.emit('txLeaderboard', (board: { ffa: TxBoardEntry[]; team: TxBoardEntry[] }) => {
        window.clearTimeout(timer)
        resolve(board ?? { ffa: [], team: [] })
      })
    }
    if (socket.connected) send()
    else socket.once('connect', send)
  })
}

const SESSION_KEY = 'dictation-session'

export function saveTxSession(session: TxSession): void {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

export function loadTxSession(): TxSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as TxSession) : null
  } catch {
    return null
  }
}

export function clearTxSession(): void {
  sessionStorage.removeItem(SESSION_KEY)
}
