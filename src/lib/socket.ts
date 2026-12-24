import { io, type Socket } from 'socket.io-client'
import type { AnswerPayload, RoomPublic, RoomSettings, SessionInfo } from '../../shared/types.ts'

type Ack<T> = (result: T) => void
type RoomAck =
  | { ok: true; session: SessionInfo; room: RoomPublic }
  | { ok: false; error: string }

let socket: Socket | null = null

export function getSocket(): Socket {
  if (!socket) {
    socket = io({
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

export function joinRoom(name: string, code: string): Promise<RoomAck> {
  return emitAck('joinRoom', { name, code })
}

export function reconnectRoom(session: SessionInfo): Promise<RoomAck> {
  return emitAck('reconnectRoom', session)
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

function emitAck(event: string, payload: unknown): Promise<RoomAck> {
  return new Promise((resolve) => {
    getSocket().emit(event, payload, ((result: RoomAck) => {
      resolve(result)
    }) as Ack<RoomAck>)
  })
}
