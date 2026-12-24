import { randomBytes } from 'node:crypto'
import type { Server, Socket } from 'socket.io'
import { isAlgorithmCorrect } from '../shared/algorithm.ts'
import { generateQuestions, type GeneratedQuestion } from '../shared/questions.ts'
import { scoreAnswer } from '../shared/scoring.ts'
import { sanitizeName, sanitizeSettings } from '../shared/settings.ts'
import {
  DEFAULT_SETTINGS,
  MAX_PLAYERS,
  questionSeconds,
  type AnswerPayload,
  type PlayerPublic,
  type RoomPhase,
  type RoomPublic,
  type RoomSettings,
  type SessionInfo,
} from '../shared/types.ts'

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const COUNTDOWN_MS = 3000
const REVEAL_MS = 2800
const RECONNECT_GRACE_MS = 25000

interface Player {
  id: string
  token: string
  name: string
  socketId: string | null
  score: number
  connected: boolean
  answered: boolean
  lastCorrect: boolean | null
  lastPoints: number
  lastTimeMs: number | null
  disconnectTimer: NodeJS.Timeout | null
}

interface Room {
  code: string
  hostId: string
  settings: RoomSettings
  phase: RoomPhase
  players: Player[]
  questions: GeneratedQuestion[]
  questionIndex: number
  questionStartedAt: number
  questionEndsAt: number
  questionDurationMs: number
  countdownEndsAt: number | null
  timers: NodeJS.Timeout[]
}

function makeId(): string {
  return randomBytes(8).toString('hex')
}

function makeCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let code = ''
    for (let i = 0; i < 4; i += 1) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
    }
    if (!existing.has(code)) return code
  }
  throw new Error('Could not allocate a room code')
}

export class RoomManager {
  private rooms = new Map<string, Room>()
  private socketIndex = new Map<string, { code: string; playerId: string }>()
  private io: Server

  constructor(io: Server) {
    this.io = io
  }

  attach(socket: Socket): void {
    socket.on('createRoom', (payload, ack) => {
      this.handleCreate(socket, payload, ack)
    })
    socket.on('joinRoom', (payload, ack) => {
      this.handleJoin(socket, payload, ack)
    })
    socket.on('reconnectRoom', (payload, ack) => {
      this.handleReconnect(socket, payload, ack)
    })
    socket.on('updateSettings', (payload) => {
      this.handleSettings(socket, payload)
    })
    socket.on('startGame', () => {
      this.handleStart(socket)
    })
    socket.on('submitAnswer', (payload) => {
      this.handleAnswer(socket, payload)
    })
    socket.on('playAgain', () => {
      this.handlePlayAgain(socket)
    })
    socket.on('leaveRoom', () => {
      this.handleLeave(socket, true)
    })
    socket.on('disconnect', () => {
      this.handleLeave(socket, false)
    })
  }

  private handleCreate(
    socket: Socket,
    payload: { name?: string; settings?: Partial<RoomSettings> },
    ack?: (result: { ok: true; session: SessionInfo; room: RoomPublic } | { ok: false; error: string }) => void,
  ): void {
    const name = sanitizeName(payload?.name ?? '')
    if (name.length < 2) {
      ack?.({ ok: false, error: 'Enter a name with at least 2 characters.' })
      return
    }

    this.handleLeave(socket, true)
    const code = makeCode(new Set(this.rooms.keys()))
    const player = this.createPlayer(name, socket.id)
    const room: Room = {
      code,
      hostId: player.id,
      settings: sanitizeSettings(payload?.settings ?? DEFAULT_SETTINGS),
      phase: 'lobby',
      players: [player],
      questions: [],
      questionIndex: 0,
      questionStartedAt: 0,
      questionEndsAt: 0,
      questionDurationMs: 0,
      countdownEndsAt: null,
      timers: [],
    }
    this.rooms.set(code, room)
    this.bindSocket(socket, room, player)
    const session = { playerId: player.id, token: player.token, code }
    ack?.({ ok: true, session, room: this.toPublic(room) })
    this.broadcast(room)
  }

  private handleJoin(
    socket: Socket,
    payload: { name?: string; code?: string },
    ack?: (result: { ok: true; session: SessionInfo; room: RoomPublic } | { ok: false; error: string }) => void,
  ): void {
    const name = sanitizeName(payload?.name ?? '')
    const code = (payload?.code ?? '').trim().toUpperCase()
    if (name.length < 2) {
      ack?.({ ok: false, error: 'Enter a name with at least 2 characters.' })
      return
    }
    const room = this.rooms.get(code)
    if (!room) {
      ack?.({ ok: false, error: 'No room found with that code.' })
      return
    }
    if (room.phase !== 'lobby') {
      ack?.({ ok: false, error: 'That game has already started.' })
      return
    }
    if (room.players.length >= MAX_PLAYERS) {
      ack?.({ ok: false, error: 'This room already has 5 players.' })
      return
    }
    if (room.players.some((player) => player.name.toLowerCase() === name.toLowerCase())) {
      ack?.({ ok: false, error: 'That name is already taken in this room.' })
      return
    }

    this.handleLeave(socket, true)
    const player = this.createPlayer(name, socket.id)
    room.players.push(player)
    this.bindSocket(socket, room, player)
    ack?.({
      ok: true,
      session: { playerId: player.id, token: player.token, code },
      room: this.toPublic(room),
    })
    this.broadcast(room)
  }

  private handleReconnect(
    socket: Socket,
    payload: { code?: string; playerId?: string; token?: string },
    ack?: (result: { ok: true; session: SessionInfo; room: RoomPublic } | { ok: false; error: string }) => void,
  ): void {
    const room = this.rooms.get((payload?.code ?? '').toUpperCase())
    const player = room?.players.find((entry) => entry.id === payload?.playerId)
    if (!room || !player || player.token !== payload?.token) {
      ack?.({ ok: false, error: 'Could not restore that seat.' })
      return
    }
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer)
      player.disconnectTimer = null
    }
    if (player.socketId && player.socketId !== socket.id) {
      this.socketIndex.delete(player.socketId)
    }
    player.socketId = socket.id
    player.connected = true
    this.bindSocket(socket, room, player)
    ack?.({
      ok: true,
      session: { playerId: player.id, token: player.token, code: room.code },
      room: this.toPublic(room),
    })
    this.broadcast(room)
  }

  private handleSettings(socket: Socket, payload: Partial<RoomSettings>): void {
    const located = this.locate(socket)
    if (!located) return
    const { room, player } = located
    if (player.id !== room.hostId || room.phase !== 'lobby') return
    room.settings = sanitizeSettings({ ...room.settings, ...payload })
    this.broadcast(room)
  }

  private handleStart(socket: Socket): void {
    const located = this.locate(socket)
    if (!located) return
    const { room, player } = located
    if (player.id !== room.hostId || room.phase !== 'lobby') return
    if (room.players.filter((entry) => entry.connected).length < 1) return

    room.questions = generateQuestions(
      room.settings.operations,
      room.settings.difficulty,
      room.settings.questionCount,
    )
    room.questionIndex = 0
    for (const entry of room.players) {
      entry.score = 0
      this.resetAnswer(entry)
    }
    this.beginCountdown(room)
  }

  private handleAnswer(socket: Socket, payload: AnswerPayload): void {
    const located = this.locate(socket)
    if (!located) return
    const { room, player } = located
    if (room.phase !== 'question' || player.answered) return

    const value = Number(payload?.answer)
    if (!Number.isInteger(value) || value < 0) return
    const question = room.questions[room.questionIndex]
    if (!question) return

    const elapsed = Math.min(Date.now() - room.questionStartedAt, room.questionDurationMs)
    const correct =
      question.layout === 'algorithm'
        ? isAlgorithmCorrect(question.operation, question.left, question.right, {
            answer: value,
            marks: payload.marks ?? [],
            digits: payload.digits ?? [],
          })
        : value === question.answer
    player.answered = true
    player.lastCorrect = correct
    player.lastTimeMs = elapsed
    player.lastPoints = scoreAnswer(correct, elapsed, room.questionDurationMs)
    player.score += player.lastPoints
    this.broadcast(room)

    const waiting = room.players.filter((entry) => entry.connected && !entry.answered)
    if (waiting.length === 0) {
      this.revealQuestion(room)
    }
  }

  private handlePlayAgain(socket: Socket): void {
    const located = this.locate(socket)
    if (!located) return
    const { room, player } = located
    if (player.id !== room.hostId || room.phase !== 'finished') return
    this.clearTimers(room)
    room.phase = 'lobby'
    room.questions = []
    room.questionIndex = 0
    room.countdownEndsAt = null
    for (const entry of room.players) {
      entry.score = 0
      this.resetAnswer(entry)
    }
    this.broadcast(room)
  }

  private handleLeave(socket: Socket, immediate: boolean): void {
    const located = this.locate(socket)
    this.socketIndex.delete(socket.id)
    if (!located) return
    const { room, player } = located
    socket.leave(room.code)
    player.socketId = null
    player.connected = false

    if (immediate || room.phase === 'lobby') {
      this.removePlayer(room, player.id)
      return
    }

    if (player.disconnectTimer) clearTimeout(player.disconnectTimer)
    player.disconnectTimer = setTimeout(() => {
      this.removePlayer(room, player.id)
    }, RECONNECT_GRACE_MS)
    this.broadcast(room)

    if (room.phase === 'question') {
      const waiting = room.players.filter((entry) => entry.connected && !entry.answered)
      if (waiting.length === 0) this.revealQuestion(room)
    }
  }

  private beginCountdown(room: Room): void {
    this.clearTimers(room)
    room.phase = 'countdown'
    room.countdownEndsAt = Date.now() + COUNTDOWN_MS
    this.broadcast(room)
    this.schedule(room, COUNTDOWN_MS, () => this.beginQuestion(room))
  }

  private beginQuestion(room: Room): void {
    this.clearTimers(room)
    const question = room.questions[room.questionIndex]
    const durationMs = questionSeconds(question?.layout ?? 'inline') * 1000
    room.phase = 'question'
    room.countdownEndsAt = null
    room.questionStartedAt = Date.now()
    room.questionDurationMs = durationMs
    room.questionEndsAt = room.questionStartedAt + durationMs
    for (const player of room.players) this.resetAnswer(player)
    this.broadcast(room)
    this.schedule(room, durationMs, () => this.revealQuestion(room))
  }

  private revealQuestion(room: Room): void {
    if (room.phase !== 'question') return
    this.clearTimers(room)
    room.phase = 'reveal'
    this.broadcast(room)
    this.schedule(room, REVEAL_MS, () => {
      if (room.questionIndex + 1 >= room.questions.length) {
        room.phase = 'finished'
        this.broadcast(room)
        return
      }
      room.questionIndex += 1
      this.beginQuestion(room)
    })
  }

  private removePlayer(room: Room, playerId: string): void {
    const player = room.players.find((entry) => entry.id === playerId)
    if (player?.disconnectTimer) clearTimeout(player.disconnectTimer)
    room.players = room.players.filter((entry) => entry.id !== playerId)
    if (room.players.length === 0) {
      this.clearTimers(room)
      this.rooms.delete(room.code)
      return
    }
    if (room.hostId === playerId) {
      room.hostId = room.players[0]!.id
    }
    if (room.phase === 'question') {
      const waiting = room.players.filter((entry) => entry.connected && !entry.answered)
      if (waiting.length === 0) this.revealQuestion(room)
    }
    this.broadcast(room)
  }

  private createPlayer(name: string, socketId: string): Player {
    return {
      id: makeId(),
      token: makeId(),
      name,
      socketId,
      score: 0,
      connected: true,
      answered: false,
      lastCorrect: null,
      lastPoints: 0,
      lastTimeMs: null,
      disconnectTimer: null,
    }
  }

  private bindSocket(socket: Socket, room: Room, player: Player): void {
    socket.join(room.code)
    this.socketIndex.set(socket.id, { code: room.code, playerId: player.id })
  }

  private locate(socket: Socket): { room: Room; player: Player } | null {
    const index = this.socketIndex.get(socket.id)
    if (!index) return null
    const room = this.rooms.get(index.code)
    const player = room?.players.find((entry) => entry.id === index.playerId)
    if (!room || !player) return null
    return { room, player }
  }

  private resetAnswer(player: Player): void {
    player.answered = false
    player.lastCorrect = null
    player.lastPoints = 0
    player.lastTimeMs = null
  }

  private schedule(room: Room, ms: number, fn: () => void): void {
    const timer = setTimeout(fn, ms)
    room.timers.push(timer)
  }

  private clearTimers(room: Room): void {
    for (const timer of room.timers) clearTimeout(timer)
    room.timers = []
  }

  private broadcast(room: Room): void {
    this.io.to(room.code).emit('roomState', this.toPublic(room))
  }

  private toPublic(room: Room): RoomPublic {
    const question = room.questions[room.questionIndex]
    const showQuestion = room.phase === 'question' || room.phase === 'reveal'
    return {
      code: room.code,
      phase: room.phase,
      settings: room.settings,
      players: room.players.map((player) => this.toPlayerPublic(player, room.hostId)),
      question:
        showQuestion && question
          ? {
              index: room.questionIndex,
              total: room.questions.length,
              prompt: question.prompt,
              operation: question.operation,
              layout: question.layout,
              left: question.left,
              right: question.right,
              endsAt: room.questionEndsAt,
              durationMs: room.questionDurationMs,
            }
          : null,
      reveal:
        room.phase === 'reveal' && question
          ? {
              answer: question.answer,
              prompt: question.prompt,
              layout: question.layout,
              left: question.left,
              right: question.right,
              operation: question.operation,
            }
          : null,
      countdownEndsAt: room.countdownEndsAt,
      serverNow: Date.now(),
    }
  }

  private toPlayerPublic(player: Player, hostId: string): PlayerPublic {
    return {
      id: player.id,
      name: player.name,
      score: player.score,
      connected: player.connected,
      isHost: player.id === hostId,
      answered: player.answered,
      lastCorrect: player.lastCorrect,
      lastPoints: player.lastPoints,
      lastTimeMs: player.lastTimeMs,
    }
  }
}
