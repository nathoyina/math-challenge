import { io, type Socket } from 'socket.io-client'
import type { AnswerPayload, RoomPublic, RoomSettings, SessionInfo } from '../../shared/types.ts'

type Ack<T> = (result: T) => void
type RoomAck =
  | { ok: true; session: SessionInfo; room: RoomPublic }
  | { ok: false; error: string }

let socket: Socket | null = null

function vercelSocket(): boolean {
  if (typeof window === 'undefined') return false
  const host = window.location.hostname
  return host === 'vercel.app' || host.endsWith('.vercel.app')
}

export function getSocket(): Socket {
  if (!socket) {
    // Vercel serves the Vite client as static files. The game server is the
    // Socket.IO function, and that host only upgrades WebSocket connections.
    socket = vercelSocket()
      ? io({
          autoConnect: true,
          path: '/api/socket-io',
          transports: ['websocket'],
        })
      : io({
          autoConnect: true,
          transports: ['websocket', 'polling'],
        })
  }
  return socket
}

export function createRoom(
  name: string,
  settings: RoomSettings,
): Promise<RoomAck> {
  return emitAck('createRoom', { name, settings })
}

export async function joinRoom(name: string, code: string): Promise<RoomAck> {
  let result = await emitAck('joinRoom', { name, code })
  // Rooms live in one function instance. A new socket can land on a different
  // instance and miss the room, so bounce the connection and try again.
  for (
    let attempt = 0;
    vercelSocket() && attempt < 4 && !result.ok && result.error === 'No room found with that code.';
    attempt += 1
  ) {
    await bounceSocket()
    result = await emitAck('joinRoom', { name, code })
  }
  return result
}

export async function reconnectRoom(session: SessionInfo): Promise<RoomAck> {
  let result = await emitAck('reconnectRoom', session)
  for (
    let attempt = 0;
    vercelSocket() && attempt < 4 && !result.ok && result.error === 'Could not restore that seat.';
    attempt += 1
  ) {
    await bounceSocket()
    result = await emitAck('reconnectRoom', session)
  }
  return result
}

export function updateSettings(settings: Partial<RoomSettings>): void {
  getSocket().emit('updateSettings', settings)
}

export function startGame(): void {
  getSocket().emit('startGame')
}

export function submitAnswer(payload: AnswerPayload): void {
  getSocket().emit('submitAnswer', payload)
}

export function playAgain(): void {
  getSocket().emit('playAgain')
}

export function leaveRoom(): void {
  getSocket().emit('leaveRoom')
}

const ACK_TIMEOUT_MS = 8000

async function bounceSocket(): Promise<void> {
  const socket = getSocket()
  socket.disconnect()
  socket.connect()
  if (socket.connected) return
  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(() => resolve(), ACK_TIMEOUT_MS)
    socket.once('connect', () => {
      window.clearTimeout(timer)
      resolve()
    })
  })
}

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
      finish({
        ok: false,
        error: 'Could not reach the game server. Check your connection and try again.',
      })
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

    const onConnect = () => {
      send()
    }

    if (socket.connected) send()
    else socket.on('connect', onConnect)
  })
}
