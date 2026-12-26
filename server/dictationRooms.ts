import { randomBytes } from 'node:crypto'
import type { Server, Socket } from 'socket.io'
import {
  DEFAULT_TX_SETTINGS,
  TX_MAX_PLAYERS,
  type TxBoardEntry,
  type TxGameMode,
  type TxPhase,
  type TxPlayerPublic,
  type TxRoomPublic,
  type TxSession,
  type TxSettings,
} from '../shared/dictation/multiplayer.ts'
import {
  SURVIVAL_COUNTDOWN_MS,
  SURVIVAL_REVEAL_MS,
  meterCharge,
  pickSurvivalWord,
  waveTimeSeconds,
} from '../shared/dictation/survival.ts'
import type { SurvivalWord } from '../shared/dictation/types.ts'

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const RECONNECT_GRACE_MS = 25000

interface Player {
  id: string
  token: string
  name: string
  socketId: string | null
  connected: boolean
  lives: number
  redLives: number
  goldLives: number
  recovery: number
  eliminated: boolean
  passedRound: boolean
  skippedRound: boolean
  roundsSurvived: number
  totalPassMs: number
  passCount: number
  cheeredRound: number
  disconnectTimer: NodeJS.Timeout | null
}

interface Room {
  code: string
  hostId: string
  settings: TxSettings
  phase: TxPhase
  players: Player[]
  round: number
  word: SurvivalWord | null
  usedIds: string[]
  endsAt: number | null
  durationMs: number
  waves: number
  timers: NodeJS.Timeout[]
}

type Ack =
  | { ok: true; session: TxSession; room: TxRoomPublic }
  | { ok: false; error: string }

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

function cleanName(name: unknown): string | null {
  if (typeof name !== 'string') return null
  const trimmed = name.trim().slice(0, 16)
  return trimmed.length >= 1 ? trimmed : null
}

function cleanSettings(input: Partial<TxSettings> | undefined, current = DEFAULT_TX_SETTINGS): TxSettings {
  const gameMode: TxGameMode = input?.gameMode === 'team' ? 'team' : input?.gameMode === 'ffa' ? 'ffa' : current.gameMode
  const startingLives = Math.max(1, Math.min(5, Math.round(Number(input?.startingLives ?? current.startingLives) || current.startingLives)))
  const maxLives = Math.max(startingLives, Math.min(9, Math.round(Number(input?.maxLives ?? current.maxLives) || current.maxLives)))
  return { gameMode, startingLives, maxLives }
}

export class DictationRoomManager {
  private rooms = new Map<string, Room>()
  private socketIndex = new Map<string, { code: string; playerId: string }>()
  private board: TxBoardEntry[] = []
  private io: Server

  constructor(io: Server) {
    this.io = io
  }

  leaderboard(): { ffa: TxBoardEntry[]; team: TxBoardEntry[] } {
    const rank = (mode: TxGameMode) =>
      this.board
        .filter((entry) => entry.mode === mode)
        .sort((a, b) => b.waves - a.waves || a.createdAt - b.createdAt)
        .slice(0, 5)
    return { ffa: rank('ffa'), team: rank('team') }
  }

  attach(socket: Socket): void {
    socket.on('txCreate', (payload, ack) => this.handleCreate(socket, payload, ack))
    socket.on('txJoin', (payload, ack) => this.handleJoin(socket, payload, ack))
    socket.on('txReconnect', (payload, ack) => this.handleReconnect(socket, payload, ack))
    socket.on('txSettings', (payload) => this.handleSettings(socket, payload))
    socket.on('txStart', () => this.handleStart(socket))
    socket.on('txPass', (payload) => this.handlePass(socket, payload))
    socket.on('txSkip', (payload) => this.handleSkip(socket, payload))
    socket.on('txCheer', () => this.handleCheer(socket))
    socket.on('txAgain', () => this.handleAgain(socket))
    socket.on('txLeave', () => this.handleLeave(socket))
    socket.on('txLeaderboard', (ack) => {
      if (typeof ack === 'function') ack(this.leaderboard())
    })
    socket.on('disconnect', () => this.handleDisconnect(socket))
  }

  private handleCreate(socket: Socket, payload: { name?: string; settings?: Partial<TxSettings> }, ack?: (result: Ack) => void) {
    const name = cleanName(payload?.name)
    if (!name) {
      ack?.({ ok: false, error: 'Enter a name to create a room.' })
      return
    }
    this.dropSocket(socket)
    const code = makeCode(new Set(this.rooms.keys()))
    const player = this.makePlayer(name, socket.id)
    const room: Room = {
      code,
      hostId: player.id,
      settings: cleanSettings(payload?.settings),
      phase: 'lobby',
      players: [player],
      round: 0,
      word: null,
      usedIds: [],
      endsAt: null,
      durationMs: 0,
      waves: 0,
      timers: [],
    }
    this.rooms.set(code, room)
    this.socketIndex.set(socket.id, { code, playerId: player.id })
    socket.join(this.channel(code))
    ack?.({ ok: true, session: { playerId: player.id, token: player.token, code }, room: this.publicRoom(room) })
    this.broadcast(room)
  }

  private handleJoin(socket: Socket, payload: { name?: string; code?: string }, ack?: (result: Ack) => void) {
    const name = cleanName(payload?.name)
    const code = String(payload?.code ?? '').trim().toUpperCase()
    const room = this.rooms.get(code)
    if (!name) {
      ack?.({ ok: false, error: 'Enter a name to join.' })
      return
    }
    if (!room) {
      ack?.({ ok: false, error: 'No room found with that code.' })
      return
    }
    if (room.phase !== 'lobby') {
      ack?.({ ok: false, error: 'That match has already started.' })
      return
    }
    if (room.players.length >= TX_MAX_PLAYERS) {
      ack?.({ ok: false, error: 'That room is full.' })
      return
    }
    this.dropSocket(socket)
    const player = this.makePlayer(name, socket.id)
    room.players.push(player)
    this.socketIndex.set(socket.id, { code, playerId: player.id })
    socket.join(this.channel(code))
    ack?.({ ok: true, session: { playerId: player.id, token: player.token, code }, room: this.publicRoom(room) })
    this.broadcast(room)
  }

  private handleReconnect(socket: Socket, payload: TxSession, ack?: (result: Ack) => void) {
    const room = this.rooms.get(String(payload?.code ?? '').toUpperCase())
    const player = room?.players.find((item) => item.id === payload?.playerId && item.token === payload?.token)
    if (!room || !player) {
      ack?.({ ok: false, error: 'Could not restore that seat.' })
      return
    }
    if (player.disconnectTimer) clearTimeout(player.disconnectTimer)
    player.disconnectTimer = null
    player.connected = true
    player.socketId = socket.id
    this.socketIndex.set(socket.id, { code: room.code, playerId: player.id })
    socket.join(this.channel(room.code))
    ack?.({ ok: true, session: { playerId: player.id, token: player.token, code: room.code }, room: this.publicRoom(room) })
    this.broadcast(room)
  }

  private handleSettings(socket: Socket, payload: Partial<TxSettings>) {
    const located = this.locate(socket)
    if (!located || located.room.phase !== 'lobby' || located.player.id !== located.room.hostId) return
    located.room.settings = cleanSettings(payload, located.room.settings)
    this.broadcast(located.room)
  }

  private handleStart(socket: Socket) {
    const located = this.locate(socket)
    if (!located || located.room.phase !== 'lobby' || located.player.id !== located.room.hostId) return
    if (located.room.players.length < 1) return
    this.beginMatch(located.room)
  }

  private handlePass(socket: Socket, payload: { round?: number; elapsedMs?: number }) {
    const located = this.locate(socket)
    if (!located || located.room.phase !== 'writing') return
    if (Number(payload?.round) !== located.room.round) return
    const player = located.player
    if (player.eliminated || player.passedRound || player.skippedRound) return
    const elapsed = Math.max(200, Math.min(located.room.durationMs, Number(payload?.elapsedMs) || located.room.durationMs))
    const remaining = located.room.durationMs > 0 ? Math.max(0, (located.room.endsAt ?? Date.now()) - Date.now()) / located.room.durationMs : 0
    const gain = meterCharge(remaining, located.room.word?.charCount ?? 2, located.room.round)
    player.passedRound = true
    player.passCount += 1
    player.totalPassMs += elapsed
    player.roundsSurvived = located.room.round
    this.applyCharge(player, gain, located.room.settings.maxLives)
    if (this.alive(located.room).every((item) => item.passedRound || item.skippedRound)) {
      this.finishWave(located.room)
    } else {
      this.broadcast(located.room)
    }
  }

  private handleSkip(socket: Socket, payload: { round?: number }) {
    const located = this.locate(socket)
    if (!located || located.room.phase !== 'writing') return
    if (Number(payload?.round) !== located.room.round) return
    const player = located.player
    if (player.eliminated || player.passedRound || player.skippedRound) return
    player.skippedRound = true
    this.loseLife(player)
    if (this.alive(located.room).every((item) => item.passedRound || item.skippedRound)) {
      this.finishWave(located.room)
    } else {
      this.broadcast(located.room)
    }
  }

  private handleCheer(socket: Socket) {
    const located = this.locate(socket)
    if (!located || located.room.settings.gameMode !== 'team') return
    if (located.room.phase !== 'writing' && located.room.phase !== 'countdown') return
    if (!located.player.eliminated || located.player.cheeredRound === located.room.round) return
    located.player.cheeredRound = located.room.round
    for (const player of this.alive(located.room)) {
      this.applyCharge(player, 8, located.room.settings.maxLives)
    }
    this.broadcast(located.room)
  }

  private handleAgain(socket: Socket) {
    const located = this.locate(socket)
    if (!located || located.player.id !== located.room.hostId) return
    if (located.room.phase !== 'finished') return
    this.clearTimers(located.room)
    located.room.phase = 'lobby'
    located.room.round = 0
    located.room.word = null
    located.room.usedIds = []
    located.room.waves = 0
    located.room.endsAt = null
    for (const player of located.room.players) this.resetPlayer(player, located.room.settings)
    this.broadcast(located.room)
  }

  private handleLeave(socket: Socket) {
    this.dropSocket(socket)
  }

  private handleDisconnect(socket: Socket) {
    const located = this.locate(socket)
    this.socketIndex.delete(socket.id)
    if (!located) return
    located.player.connected = false
    located.player.socketId = null
    located.player.disconnectTimer = setTimeout(() => {
      this.removePlayer(located.room, located.player.id)
    }, RECONNECT_GRACE_MS)
    this.broadcast(located.room)
  }

  private beginMatch(room: Room) {
    this.clearTimers(room)
    room.round = 0
    room.waves = 0
    room.usedIds = []
    for (const player of room.players) this.resetPlayer(player, room.settings)
    this.startRound(room)
  }

  private startRound(room: Room) {
    this.clearTimers(room)
    room.round += 1
    room.word = pickSurvivalWord(room.round, room.usedIds)
    room.usedIds.push(room.word.id)
    room.phase = 'countdown'
    room.durationMs = SURVIVAL_COUNTDOWN_MS
    room.endsAt = Date.now() + SURVIVAL_COUNTDOWN_MS
    for (const player of room.players) {
      player.passedRound = false
      player.skippedRound = false
    }
    this.broadcast(room)
    room.timers.push(setTimeout(() => this.openWriting(room), SURVIVAL_COUNTDOWN_MS))
  }

  private openWriting(room: Room) {
    if (room.phase !== 'countdown' || !room.word) return
    const seconds = waveTimeSeconds(room.round, room.word.charCount, true)
    room.phase = 'writing'
    room.durationMs = seconds * 1000
    room.endsAt = Date.now() + room.durationMs
    this.broadcast(room)
    room.timers.push(setTimeout(() => this.timeoutWave(room), room.durationMs))
  }

  private timeoutWave(room: Room) {
    if (room.phase !== 'writing') return
    for (const player of this.alive(room)) {
      if (!player.passedRound) {
        player.skippedRound = true
        this.loseLife(player)
      }
    }
    this.finishWave(room)
  }

  private finishWave(room: Room) {
    this.clearTimers(room)
    const survivors = room.players.filter((player) => player.passedRound)
    if (survivors.length > 0) room.waves = room.round
    room.phase = 'reveal'
    room.endsAt = Date.now() + SURVIVAL_REVEAL_MS
    this.broadcast(room)
    room.timers.push(setTimeout(() => this.afterReveal(room), SURVIVAL_REVEAL_MS))
  }

  private afterReveal(room: Room) {
    const finished = this.alive(room).length === 0
    if (finished) {
      room.phase = 'finished'
      room.endsAt = null
      room.word = null
      this.recordBoard(room)
      this.broadcast(room)
      return
    }
    this.startRound(room)
  }

  private recordBoard(room: Room) {
    const names = room.players.map((player) => player.name).join(', ')
    const waves = room.settings.gameMode === 'team'
      ? room.waves
      : Math.max(0, ...room.players.map((player) => player.roundsSurvived))
    this.board.push({
      name: names,
      waves,
      mode: room.settings.gameMode,
      createdAt: Date.now(),
    })
    this.board = this.board.slice(-40)
  }

  private applyCharge(player: Player, gain: number, maxLives: number) {
    player.recovery += gain
    if (player.recovery < 100) return
    const gained = Math.floor(player.recovery / 100)
    player.recovery %= 100
    const roomLeft = Math.max(0, maxLives - player.lives)
    const add = Math.min(gained, roomLeft)
    if (add > 0) {
      player.goldLives += add
      player.lives = player.redLives + player.goldLives
    }
    if (player.lives >= maxLives) player.recovery = 0
  }

  private loseLife(player: Player) {
    if (player.goldLives > 0) player.goldLives -= 1
    else player.redLives = Math.max(0, player.redLives - 1)
    player.lives = player.redLives + player.goldLives
    if (player.lives <= 0) {
      player.eliminated = true
      player.lives = 0
    }
  }

  private alive(room: Room): Player[] {
    return room.players.filter((player) => !player.eliminated)
  }

  private resetPlayer(player: Player, settings: TxSettings) {
    player.redLives = settings.startingLives
    player.goldLives = 0
    player.lives = settings.startingLives
    player.recovery = 0
    player.eliminated = false
    player.passedRound = false
    player.skippedRound = false
    player.roundsSurvived = 0
    player.totalPassMs = 0
    player.passCount = 0
    player.cheeredRound = 0
  }

  private makePlayer(name: string, socketId: string): Player {
    return {
      id: makeId(),
      token: makeId(),
      name,
      socketId,
      connected: true,
      lives: DEFAULT_TX_SETTINGS.startingLives,
      redLives: DEFAULT_TX_SETTINGS.startingLives,
      goldLives: 0,
      recovery: 0,
      eliminated: false,
      passedRound: false,
      skippedRound: false,
      roundsSurvived: 0,
      totalPassMs: 0,
      passCount: 0,
      cheeredRound: 0,
      disconnectTimer: null,
    }
  }

  private publicRoom(room: Room): TxRoomPublic {
    const players: TxPlayerPublic[] = room.players.map((player) => ({
      id: player.id,
      name: player.name,
      connected: player.connected,
      isHost: player.id === room.hostId,
      lives: player.lives,
      redLives: player.redLives,
      goldLives: player.goldLives,
      recovery: player.recovery,
      eliminated: player.eliminated,
      passedRound: player.passedRound,
      skippedRound: player.skippedRound,
      roundsSurvived: player.roundsSurvived,
    }))
    return {
      code: room.code,
      phase: room.phase,
      settings: room.settings,
      players,
      round: room.round,
      word: room.phase === 'writing' || room.phase === 'reveal' || room.phase === 'countdown' ? room.word : null,
      endsAt: room.endsAt,
      durationMs: room.durationMs,
      serverNow: Date.now(),
      waves: room.waves,
    }
  }

  private broadcast(room: Room) {
    this.io.to(this.channel(room.code)).emit('txState', this.publicRoom(room))
  }

  private locate(socket: Socket): { room: Room; player: Player } | null {
    const index = this.socketIndex.get(socket.id)
    if (!index) return null
    const room = this.rooms.get(index.code)
    const player = room?.players.find((item) => item.id === index.playerId)
    if (!room || !player) return null
    return { room, player }
  }

  private dropSocket(socket: Socket) {
    const located = this.locate(socket)
    this.socketIndex.delete(socket.id)
    if (!located) return
    socket.leave(this.channel(located.room.code))
    this.removePlayer(located.room, located.player.id)
  }

  private removePlayer(room: Room, playerId: string) {
    const player = room.players.find((item) => item.id === playerId)
    if (player?.disconnectTimer) clearTimeout(player.disconnectTimer)
    room.players = room.players.filter((item) => item.id !== playerId)
    if (room.players.length === 0) {
      this.clearTimers(room)
      this.rooms.delete(room.code)
      return
    }
    if (room.hostId === playerId) room.hostId = room.players[0].id
    this.broadcast(room)
  }

  private channel(code: string): string {
    return `tx:${code}`
  }

  private clearTimers(room: Room) {
    for (const timer of room.timers) clearTimeout(timer)
    room.timers = []
  }
}
