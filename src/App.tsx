import { useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_SETTINGS, MAX_PLAYERS, type RoomPublic, type RoomSettings } from '../shared/types.ts'
import { GameBoard } from './components/GameBoard.tsx'
import { HowToPlay } from './components/HowToPlay.tsx'
import { PlayerList } from './components/PlayerList.tsx'
import { SettingsForm } from './components/SettingsForm.tsx'
import { useClock } from './hooks/useClock.ts'
import { isMusicMuted, startMusic, toggleMusicMuted } from './lib/music.ts'
import {
  clearSession,
  loadName,
  loadSession,
  saveName,
  saveSession,
} from './lib/session.ts'
import {
  createRoom,
  getSocket,
  joinRoom,
  leaveRoom,
  playAgain,
  reconnectRoom,
  startGame,
  submitAnswer,
  updateSettings,
} from './lib/socket.ts'
import {
  advancePractice,
  beginPracticeQuestion,
  createPracticeState,
  startPractice,
  submitPracticeAnswer,
  timeoutPractice,
  type PracticeState,
} from './practice.ts'

type Screen = 'home' | 'practice' | 'room'
type HomeTab = 'host' | 'join'

export default function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [tab, setTab] = useState<HomeTab>('host')
  const [howTo, setHowTo] = useState(false)
  const [name, setName] = useState(loadName)
  const [joinCode, setJoinCode] = useState('')
  const [settings, setSettings] = useState<RoomSettings>(DEFAULT_SETTINGS)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [room, setRoom] = useState<RoomPublic | null>(null)
  const [selfId, setSelfId] = useState<string>()
  const [practice, setPractice] = useState<PracticeState | null>(null)
  const [muted, setMuted] = useState(isMusicMuted)
  const now = useClock(room?.serverNow ?? null)
  const practiceNow = useClock(null)
  const roomRef = useRef<RoomPublic | null>(null)

  const self = room?.players.find((player) => player.id === selfId)
  const isHost = Boolean(self?.isHost)
  const practicePhase = practice?.phase ?? 'idle'
  const countdownEndsAt = practice?.countdownEndsAt ?? 0
  const questionEndsAt = practice?.question?.endsAt ?? 0

  useEffect(() => {
    const unlock = (event: Event) => {
      const target = event.target
      if (target instanceof Element && target.closest('[data-music-toggle]')) return
      if (!isMusicMuted()) void startMusic()
    }
    const syncMute = (event: StorageEvent) => {
      if (event.key === 'mathrush-muted') setMuted(event.newValue === '1')
    }
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    window.addEventListener('storage', syncMute)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
      window.removeEventListener('storage', syncMute)
    }
  }, [])

  useEffect(() => {
    const socket = getSocket()
    const onState = (next: RoomPublic) => {
      roomRef.current = next
      setRoom(next)
    }
    let restoring = false

    const restoreSeat = () => {
      const session = loadSession()
      if (!session || restoring) return
      restoring = true
      reconnectRoom(session)
        .then((result) => {
          if (result.ok) {
            roomRef.current = result.room
            setSelfId(result.session.playerId)
            setRoom(result.room)
            setScreen('room')
            setError('')
            return
          }
          const hadRoom = Boolean(roomRef.current)
          roomRef.current = null
          clearSession()
          setRoom(null)
          setSelfId(undefined)
          if (hadRoom) {
            setScreen('home')
            setError('Lost the connection to that room. Create or join again.')
          }
        })
        .finally(() => {
          restoring = false
        })
    }

    socket.on('roomState', onState)
    socket.on('connect', restoreSeat)
    if (socket.connected) restoreSeat()

    return () => {
      socket.off('roomState', onState)
      socket.off('connect', restoreSeat)
    }
  }, [])

  useEffect(() => {
    if (!practice) return
    const tick = () => {
      const currentTime = Date.now()
      setPractice((current) => {
        if (!current) return current
        if (
          current.phase === 'countdown' &&
          current.countdownEndsAt &&
          currentTime >= current.countdownEndsAt
        ) {
          return beginPracticeQuestion(current)
        }
        if (
          current.phase === 'question' &&
          current.question &&
          currentTime >= current.question.endsAt
        ) {
          return timeoutPractice(current)
        }
        return current
      })
    }
    tick()
    const timer = window.setInterval(tick, 50)
    return () => window.clearInterval(timer)
  }, [practicePhase, countdownEndsAt, questionEndsAt])

  useEffect(() => {
    if (!practice || practice.phase !== 'reveal') return
    const timer = window.setTimeout(() => {
      setPractice((current) => (current ? advancePractice(current) : current))
    }, 2200)
    return () => window.clearTimeout(timer)
  }, [practice])

  const rankedPractice = useMemo(() => (practice ? [practice.player] : []), [practice])

  function persistName(next: string) {
    setName(next)
    saveName(next)
  }

  async function handleCreate() {
    setError('')
    if (name.trim().length < 2) {
      setError('Enter a name with at least 2 characters.')
      return
    }
    try {
      const result = await createRoom(name, settings)
      if (!result.ok) {
        setError(result.error)
        return
      }
      saveSession(result.session)
      saveName(name)
      roomRef.current = result.room
      setSelfId(result.session.playerId)
      setRoom(result.room)
      setScreen('room')
    } catch {
      setError('Could not create the room. Try again.')
    }
  }

  async function handleJoin() {
    setError('')
    if (name.trim().length < 2) {
      setError('Enter a name with at least 2 characters.')
      return
    }
    try {
      const result = await joinRoom(name, joinCode)
      if (!result.ok) {
        setError(result.error)
        return
      }
      saveSession(result.session)
      saveName(name)
      roomRef.current = result.room
      setSelfId(result.session.playerId)
      setRoom(result.room)
      setScreen('room')
    } catch {
      setError('Could not join the room. Try again.')
    }
  }

  function handleLeave() {
    leaveRoom()
    clearSession()
    roomRef.current = null
    setRoom(null)
    setSelfId(undefined)
    setPractice(null)
    setScreen('home')
  }

  function startPracticeRun() {
    const playerName = name.trim() || 'You'
    persistName(playerName)
    setPractice(startPractice(createPracticeState(settings, playerName)))
    setScreen('practice')
  }

  async function copyCode() {
    if (!room) return
    await navigator.clipboard.writeText(room.code)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="app-shell">
      <div className="sky" aria-hidden="true">
        <span className="cloud c1" />
        <span className="cloud c2" />
        <span className="cloud c3" />
        <span className="spark s1">✦</span>
        <span className="spark s2">+</span>
        <span className="spark s3">✦</span>
      </div>
      <div className="hills" aria-hidden="true" />

      <header className="top-actions">
        <button
          type="button"
          className="icon-btn"
          data-music-toggle=""
          onClick={() => {
            setMuted(toggleMusicMuted())
          }}
          aria-label={muted ? 'Unmute music' : 'Mute music'}
          aria-pressed={muted}
        >
          {muted ? 'Off' : '♪'}
        </button>
        <button type="button" className="icon-btn" onClick={() => setHowTo(true)} aria-label="How to play">
          ?
        </button>
      </header>

      <div className="stage">
        <div className="brand">
          <h1>
            MATH <span>RUSH</span>
          </h1>
          <p>
            1–{MAX_PLAYERS} players · Speed scoring
          </p>
        </div>

        {screen === 'home' ? (
          <section className="panel">
            <div className="tabs">
              <button
                type="button"
                className={tab === 'host' ? 'tab on' : 'tab'}
                onClick={() => setTab('host')}
              >
                Host game
              </button>
              <button
                type="button"
                className={tab === 'join' ? 'tab on' : 'tab'}
                onClick={() => setTab('join')}
              >
                Join game
              </button>
            </div>

            <label className="field">
              Your name
              <input
                value={name}
                maxLength={16}
                placeholder="Enter your name"
                onChange={(event) => persistName(event.target.value)}
              />
            </label>

            {tab === 'host' ? (
              <>
                <SettingsForm settings={settings} onChange={setSettings} />
                <button type="button" className="primary-btn" onClick={handleCreate}>
                  Create room
                </button>
                <button type="button" className="secondary-btn" onClick={startPracticeRun}>
                  Practice solo
                </button>
              </>
            ) : (
              <>
                <label className="field">
                  Room code
                  <input
                    value={joinCode}
                    maxLength={4}
                    placeholder="Enter 4-letter code"
                    onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                  />
                </label>
                <button type="button" className="primary-btn" onClick={handleJoin}>
                  Join room
                </button>
              </>
            )}
            {error ? <p className="error">{error}</p> : null}
          </section>
        ) : null}

        {screen === 'practice' && practice ? (
          <section className="panel">
            {practice.phase === 'finished' ? (
              <Results
                title="Sprint complete"
                score={practice.player.score}
                players={rankedPractice}
                actionLabel="Play again"
                onAction={() => setPractice(startPractice(practice))}
                secondaryLabel="Back home"
                onSecondary={() => {
                  setPractice(null)
                  setScreen('home')
                }}
              />
            ) : (
              <GameBoard
                phase={practice.phase}
                question={practice.question}
                reveal={practice.reveal}
                countdownEndsAt={practice.countdownEndsAt}
                now={practiceNow}
                players={rankedPractice}
                selfId="you"
                locked={practice.locked}
                onSubmit={(payload) =>
                  setPractice((current) =>
                    current ? submitPracticeAnswer(current, payload) : current,
                  )
                }
              />
            )}
          </section>
        ) : null}

        {screen === 'room' && room ? (
          <section className="panel">
            {room.phase === 'lobby' ? (
              <>
                <p className="panel-kicker">Room code</p>
                <button type="button" className="room-code" onClick={copyCode}>
                  {room.code}
                </button>
                <p className="copy-link">{copied ? 'Copied!' : 'Tap the code to copy'}</p>
                <p className="settings-summary">
                  {room.settings.questionCount} questions · 20s, 30s for renaming ·{' '}
                  {room.settings.difficulty}
                </p>
                <div className="board-head">
                  <h2>Players</h2>
                  <span>
                    {room.players.length} / {MAX_PLAYERS}
                  </span>
                </div>
                <PlayerList players={room.players} phase={room.phase} selfId={selfId} />
                {isHost ? (
                  <SettingsForm
                    settings={room.settings}
                    onChange={(next) => {
                      setRoom({ ...room, settings: next })
                      updateSettings(next)
                    }}
                  />
                ) : null}
                {isHost ? (
                  <button type="button" className="primary-btn" onClick={startGame}>
                    Start game
                  </button>
                ) : (
                  <p className="hint">Waiting for the host to start…</p>
                )}
              </>
            ) : null}

            {room.phase === 'countdown' || room.phase === 'question' || room.phase === 'reveal' ? (
              <GameBoard
                phase={room.phase}
                question={room.question}
                reveal={room.reveal}
                countdownEndsAt={room.countdownEndsAt}
                now={now}
                players={room.players}
                selfId={selfId}
                locked={Boolean(self?.answered) || room.phase !== 'question'}
                onSubmit={submitAnswer}
              />
            ) : null}

            {room.phase === 'finished' ? (
              <Results
                title="Challenge over"
                score={self?.score ?? 0}
                players={room.players}
                actionLabel={isHost ? 'Back to lobby' : 'Waiting for host'}
                actionDisabled={!isHost}
                onAction={playAgain}
              />
            ) : null}
          </section>
        ) : null}

        {screen !== 'home' ? (
          <button type="button" className="leave-btn" onClick={handleLeave}>
            Leave
          </button>
        ) : null}
      </div>
      {howTo ? <HowToPlay onClose={() => setHowTo(false)} /> : null}
    </div>
  )
}

function Results({
  title,
  score,
  players,
  actionLabel,
  actionDisabled,
  onAction,
  secondaryLabel,
  onSecondary,
}: {
  title: string
  score: number
  players: RoomPublic['players']
  actionLabel: string
  actionDisabled?: boolean
  onAction: () => void
  secondaryLabel?: string
  onSecondary?: () => void
}) {
  const ranked = [...players].sort((a, b) => b.score - a.score)
  return (
    <div className="results">
      <p className="panel-kicker">{title}</p>
      <h2 className="score-line">{score} pts</h2>
      <ol className="podium">
        {ranked.map((player, index) => (
          <li key={player.id}>
            <span>#{index + 1}</span>
            <strong>{player.name}</strong>
            <em>{player.score}</em>
          </li>
        ))}
      </ol>
      <button type="button" className="primary-btn" disabled={actionDisabled} onClick={onAction}>
        {actionLabel}
      </button>
      {secondaryLabel && onSecondary ? (
        <button type="button" className="secondary-btn" onClick={onSecondary}>
          {secondaryLabel}
        </button>
      ) : null}
    </div>
  )
}
