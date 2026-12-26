import { useEffect, useMemo, useRef, useState } from 'react'
import { buildDailyPuzzle, challengeNumber, msUntilNextSgtMidnight, shiftDate, sgtDate, DICTATION_START } from '../../shared/dictation/puzzle.ts'
import { summarizeDictation, totalScore, wordScore } from '../../shared/dictation/scoring.ts'
import {
  SOLO_STARTING_LIVES,
  SURVIVAL_COUNTDOWN_MS,
  meterCharge,
  paceTone,
  pickSurvivalWord,
  waveTimeSeconds,
} from '../../shared/dictation/survival.ts'
import type { DictationMode, DictationWord, WordResult } from '../../shared/dictation/types.ts'
import { DEFAULT_TX_SETTINGS, TX_MAX_PLAYERS, type TxRoomPublic, type TxSettings } from '../../shared/dictation/multiplayer.ts'
import { HanziPad, type HanziPadHandle } from './HanziPad.tsx'
import { gradeCharacter, loadStrokeMedians, warmLookup, type Stroke } from './recognize.ts'
import { playFail, playPartial, playPass, isDictationMuted, toggleDictationMuted } from './sfx.ts'
import { speakChinese } from './speech.ts'
import {
  againDictation,
  cheerDictation,
  clearTxSession,
  createDictationRoom,
  joinDictationRoom,
  leaveDictationRoom,
  loadDictationBoard,
  loadTxSession,
  passDictationRound,
  reconnectDictationRoom,
  saveTxSession,
  skipDictationRound,
  startDictationMatch,
  updateDictationSettings,
} from './socket.ts'
import { getSocket } from '../lib/socket.ts'
import {
  listSavedDates,
  loadRun,
  loadSoloBest,
  loadTheme,
  saveRun,
  saveSoloBest,
  saveTheme,
} from './storage.ts'
import './dictation.css'

type Screen = 'home' | 'daily' | 'primary' | 'replay' | 'survival' | 'multi' | 'results'

interface DictationAppProps {
  onExit: () => void
  initialRoom?: string
}

function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function sentenceParts(sentence: string): [string, string] {
  const [before, after] = sentence.split('___')
  return [before ?? '', after ?? '']
}

export function DictationApp({ onExit, initialRoom = '' }: DictationAppProps) {
  const [theme, setTheme] = useState(loadTheme)
  const [muted, setMuted] = useState(isDictationMuted)
  const [screen, setScreen] = useState<Screen>(initialRoom ? 'multi' : 'home')
  const [howTo, setHowTo] = useState(false)
  const [playDate, setPlayDate] = useState(sgtDate())
  const [resultMode, setResultMode] = useState<DictationMode>('daily')
  const [resultDate, setResultDate] = useState(sgtDate())
  const today = sgtDate()
  const number = challengeNumber(today)

  useEffect(() => {
    warmLookup()
    document.documentElement.dataset.txTheme = theme
  }, [theme])

  const openResults = (mode: DictationMode, dateStr: string) => {
    setResultMode(mode)
    setResultDate(dateStr)
    setScreen('results')
  }

  return (
    <div className="tx-root" data-theme={theme}>
      <div className="tx-shell">
        {screen === 'home' ? (
          <Home
            number={number}
            today={today}
            muted={muted}
            onMute={() => setMuted(toggleDictationMuted())}
            onTheme={() => {
              const next = theme === 'dark' ? 'paper' : 'dark'
              setTheme(next)
              saveTheme(next)
            }}
            onHowTo={() => setHowTo(true)}
            onDaily={() => {
              if (loadRun(today, 'daily')) openResults('daily', today)
              else {
                setPlayDate(today)
                setScreen('daily')
              }
            }}
            onPrimary={() => {
              if (loadRun(today, 'primary')) openResults('primary', today)
              else {
                setPlayDate(today)
                setScreen('primary')
              }
            }}
            onReplay={() => setScreen('replay')}
            onSurvival={() => setScreen('survival')}
            onMulti={() => setScreen('multi')}
            onMath={onExit}
            dailyDone={Boolean(loadRun(today, 'daily'))}
            primaryDone={Boolean(loadRun(today, 'primary'))}
          />
        ) : null}

        {screen === 'daily' || screen === 'primary' ? (
          <DailyPlay
            mode={screen}
            dateStr={playDate}
            onExit={() => setScreen('home')}
            onDone={(results) => {
              const summary = summarizeDictation(results, screen)
              saveRun({ dateStr: playDate, mode: screen, results, summary })
              openResults(screen, playDate)
            }}
          />
        ) : null}

        {screen === 'replay' ? (
          <Replay
            today={today}
            onBack={() => setScreen('home')}
            onPlay={(dateStr, mode) => {
              if (loadRun(dateStr, mode)) openResults(mode, dateStr)
              else {
                setPlayDate(dateStr)
                setScreen(mode)
              }
            }}
          />
        ) : null}

        {screen === 'results' ? (
          <Results
            dateStr={resultDate}
            mode={resultMode}
            onHome={() => setScreen('home')}
            onReplay={() => {
              setPlayDate(resultDate)
              setScreen(resultMode)
            }}
          />
        ) : null}

        {screen === 'survival' ? <SoloSurvival onBack={() => setScreen('home')} /> : null}
        {screen === 'multi' ? <Multiplayer initialRoom={initialRoom} onBack={() => setScreen('home')} /> : null}
      </div>

      {howTo ? (
        <div className="tx-modal" onClick={() => setHowTo(false)}>
          <div className="tx-card" onClick={(event) => event.stopPropagation()}>
            <h2>How to Play</h2>
            <ul>
              <li><strong>7 daily phrases:</strong> Hand-write each word from K2 up to Sec 4 Higher Chinese.</li>
              <li><strong>Bonus phrase:</strong> Some days add one extra word. A full bonus write adds points.</li>
              <li><strong>Lift between strokes:</strong> Draw clear and separate strokes. Avoid cursive or joined lines.</li>
            </ul>
            <button type="button" className="tx-primary" onClick={() => setHowTo(false)}>Got it</button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function Home(props: {
  number: number
  today: string
  muted: boolean
  dailyDone: boolean
  primaryDone: boolean
  onMute: () => void
  onTheme: () => void
  onHowTo: () => void
  onDaily: () => void
  onPrimary: () => void
  onReplay: () => void
  onSurvival: () => void
  onMulti: () => void
  onMath: () => void
}) {
  const [left, setLeft] = useState(msUntilNextSgtMidnight())
  useEffect(() => {
    const timer = window.setInterval(() => setLeft(msUntilNextSgtMidnight()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <>
      <div className="tx-top">
        <button type="button" className="tx-back" onClick={props.onMath}>Math Rush</button>
        <div className="tx-top">
          <button type="button" className="tx-icon" onClick={props.onMute} aria-label="Mute sound">{props.muted ? 'Off' : '♪'}</button>
          <button type="button" className="tx-icon" onClick={props.onTheme} aria-label="Switch theme">◐</button>
        </div>
      </div>
      <section className="tx-notebook">
        <div className="tx-kicker">听写</div>
        <div className="tx-top">
          <span className="tx-chip">听写 #{props.number} · {props.today}</span>
          <button type="button" className="tx-icon" onClick={props.onHowTo} aria-label="How to play">?</button>
        </div>
        <div className="tx-logo">听写</div>
        <h1 className="tx-title">What&apos;s your Chinese Age?</h1>
        <p className="tx-sub">7 questions from K2 to Secondary 4. Get your age.</p>
        <button type="button" className="tx-primary" onClick={props.onDaily}>
          {props.dailyDone ? 'View Today\'s Results' : 'Begin today\'s test'}
          <div>{props.dailyDone ? '查看成绩' : '开始'}</div>
        </button>
        <div className="tx-modes">
          <button type="button" className="tx-mode" onClick={props.onPrimary}>
            <strong>Primary</strong>
            <span>{props.primaryDone ? 'View Today' : 'The same daily game'}</span>
          </button>
          <button type="button" className="tx-mode hot" onClick={props.onSurvival}>
            <strong>Survival</strong>
            <span>Single Player</span>
          </button>
          <button type="button" className="tx-mode" onClick={props.onReplay}>
            <strong>Replay</strong>
            <span>Daily archive</span>
          </button>
          <button type="button" className="tx-mode hot" onClick={props.onMulti}>
            <strong>Multiplayer</strong>
            <span>Survival FFA or Team</span>
          </button>
        </div>
        <p className="tx-foot">Resets daily at 12:00 AM SGT · next in {formatClock(left)}</p>
      </section>
    </>
  )
}

function DailyPlay({
  mode,
  dateStr,
  onExit,
  onDone,
}: {
  mode: DictationMode
  dateStr: string
  onExit: () => void
  onDone: (results: WordResult[]) => void
}) {
  const puzzle = useMemo(() => buildDailyPuzzle(dateStr, mode), [dateStr, mode])
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<WordResult[]>([])
  const word = puzzle.words[index]
  if (!word) return null

  function advance(result: WordResult) {
    const next = [...results, result]
    if (index + 1 >= puzzle.words.length) {
      onDone(next)
      return
    }
    setResults(next)
    setIndex((value) => value + 1)
  }

  return (
    <WordWriter
      key={word.id}
      word={word}
      index={index}
      total={Math.min(7, puzzle.words.length)}
      bonus={word.tier >= 13}
      speak={false}
      onExit={onExit}
      onSkip={(elapsedSec) => {
        const chars = Array.from(word.word)
        advance(blankResult(word, chars.length, elapsedSec, true))
      }}
      last={index + 1 >= puzzle.words.length}
      onGraded={(result) => advance({ ...result, id: word.id, sgLevel: word.sgLevel, tier: word.tier })}
    />
  )
}

function blankResult(word: DictationWord, totalChars: number, elapsedSec: number, skipped: boolean): WordResult {
  return {
    id: word.id,
    word: word.word,
    pinyin: word.pinyin,
    meaning: word.meaning,
    sgLevel: word.sgLevel,
    tier: word.tier,
    skipped,
    correctChars: 0,
    totalChars,
    charResults: Array.from({ length: totalChars }, () => false),
    charNeatness: Array.from({ length: totalChars }, () => null),
    score: 0,
    elapsedSec,
  }
}

function WordWriter({
  word,
  index,
  total,
  bonus,
  speak,
  timeLimitSec,
  onExit,
  onSkip,
  onGraded,
  allowRetry = false,
  autoStart = false,
  last = false,
}: {
  word: Pick<DictationWord, 'word' | 'pinyin' | 'meaning' | 'sentence'>
  index: number
  total: number
  bonus?: boolean
  speak: boolean
  timeLimitSec?: number
  onExit?: () => void
  onSkip: (elapsedSec: number) => void
  onGraded: (result: WordResult, passed: boolean) => void
  allowRetry?: boolean
  autoStart?: boolean
  last?: boolean
}) {
  const chars = useMemo(() => Array.from(word.word), [word.word])
  const pads = useRef<Array<HanziPadHandle | null>>([])
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now())
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<Array<'pass' | 'fail' | null>>(chars.map(() => null))
  const [message, setMessage] = useState('')
  const [verdict, setVerdict] = useState<'correct' | 'wrong' | null>(null)
  const [pendingResult, setPendingResult] = useState<WordResult | null>(null)
  const [before, after] = sentenceParts(word.sentence)
  const timedOut = useRef(false)
  const verdictRef = useRef<HTMLParagraphElement | null>(null)

  useEffect(() => {
    if (autoStart) setStartedAt(Date.now())
  }, [autoStart])

  useEffect(() => {
    if (speak) speakChinese(word.word)
  }, [speak, word.word])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 100)
    return () => window.clearInterval(timer)
  }, [])

  const elapsed = startedAt ? (now - startedAt) / 1000 : 0
  const remaining = timeLimitSec != null && startedAt ? Math.max(0, timeLimitSec - elapsed) : null

  useEffect(() => {
    if (!verdict) return
    verdictRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [verdict])

  useEffect(() => {
    if (remaining !== 0 || busy || timedOut.current) return
    timedOut.current = true
    onSkip(timeLimitSec ?? elapsed)
  }, [remaining, busy, onSkip, timeLimitSec, elapsed])

  async function submit() {
    if (busy || pendingResult) return
    setBusy(true)
    setMessage('')
    setVerdict(null)
    try {
      const grades = []
      const passedFlags: boolean[] = []
      for (let charIndex = 0; charIndex < chars.length; charIndex += 1) {
        const stroke = pads.current[charIndex]?.getStrokes() ?? []
        const grade = await gradeCharacter(stroke, chars[charIndex] ?? '')
        grades.push(grade)
        passedFlags.push(grade.passed)
        setFeedback((current) => {
          const next = [...current]
          next[charIndex] = grade.passed ? 'pass' : 'fail'
          return next
        })
      }
      if (chars.length === 2 && chars[0] === chars[1] && passedFlags.some(Boolean)) {
        passedFlags[0] = true
        passedFlags[1] = true
        setFeedback(['pass', 'pass'])
      }
      const correct = passedFlags.filter(Boolean).length
      const passed = correct === chars.length
      setVerdict(passed ? 'correct' : 'wrong')
      if (passed) playPass()
      else if (correct > 0) playPartial()
      else playFail()

      if (allowRetry && !passed) {
        setMessage('Wrong — fix or clear and try again.')
        return
      }

      setPendingResult({
        id: 'word' in word && 'id' in word ? String((word as DictationWord).id ?? '') : '',
        word: word.word,
        pinyin: word.pinyin,
        meaning: word.meaning,
        sgLevel: 'sgLevel' in word ? String((word as DictationWord).sgLevel) : '',
        tier: 'tier' in word ? Number((word as DictationWord).tier) : 0,
        skipped: false,
        correctChars: correct,
        totalChars: chars.length,
        charResults: passedFlags,
        charNeatness: grades.map((grade) => grade.neatness),
        score: wordScore(correct, chars.length),
        elapsedSec: Math.round(elapsed * 10) / 10,
      })
    } catch {
      setVerdict('wrong')
      setMessage('Could not finish grading. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <div className="tx-play-head">
        <span>{bonus ? `BONUS · ${index + 1}` : `${index + 1} / ${total}`}</span>
        <span className="tx-timer">{remaining != null ? `${remaining.toFixed(1)}s` : `${elapsed.toFixed(1)}s`}</span>
        <div className="tx-top">
          {onExit ? <button type="button" className="tx-icon" onClick={onExit} aria-label="Back">‹</button> : null}
          {speak ? <button type="button" className="tx-icon" onClick={() => speakChinese(word.word)} aria-label="Pronounce phrase">▶</button> : null}
        </div>
      </div>
      <div className="tx-card tx-prompt">
        <div className="tx-pinyin">{word.pinyin}</div>
        {word.sentence ? (
          <div className="tx-sentence">
            {before}<span className="tx-blank">{word.pinyin}</span>{after}
          </div>
        ) : null}
        <div className="tx-meaning">{word.meaning}</div>
      </div>
      <div className="tx-boxes">
        {chars.map((char, charIndex) => (
          <div className="tx-box-wrap" key={`${char}-${charIndex}`}>
            <div className="tx-box-tools">
              <button type="button" aria-label={`Undo stroke for character ${charIndex + 1}`} onClick={() => pads.current[charIndex]?.undo()}>↶</button>
              <button type="button" aria-label={`Clear character ${charIndex + 1}`} onClick={() => pads.current[charIndex]?.clear()}>✕</button>
            </div>
            <HanziPad
              ref={(handle) => {
                pads.current[charIndex] = handle
              }}
              disabled={busy || Boolean(pendingResult)}
              feedback={feedback[charIndex]}
              onFirstStroke={() => setStartedAt((value) => value ?? Date.now())}
            />
            {feedback[charIndex] ? (
              <p className={feedback[charIndex] === 'pass' ? 'tx-mark pass' : 'tx-mark fail'}>
                {allowRetry
                  ? (feedback[charIndex] === 'pass' ? 'Correct' : 'Wrong')
                  : (feedback[charIndex] === 'pass' ? `Correct · ${char}` : `Wrong · ${char}`)}
              </p>
            ) : null}
          </div>
        ))}
      </div>
      <p className="tx-hint">{startedAt ? 'One character per box · Standard stroke order grades best' : 'Timer starts on touch · Standard stroke order grades best'}</p>
      {verdict ? (
        <p ref={verdictRef} className={verdict === 'correct' ? 'tx-verdict pass' : 'tx-verdict fail'} role="status">
          {verdict === 'correct' ? 'Correct' : 'Wrong'}
        </p>
      ) : null}
      {message ? <p className="tx-error">{message}</p> : null}
      <div className="tx-actions">
        {pendingResult ? (
          <button
            type="button"
            className="tx-primary"
            onClick={() => onGraded(pendingResult, pendingResult.correctChars === pendingResult.totalChars)}
          >
            {last ? 'See results' : 'Next'}
          </button>
        ) : (
          <>
            <button type="button" className="tx-ghost" disabled={busy} onClick={() => {
              setVerdict(null)
              setFeedback(chars.map(() => null))
              setMessage('')
              pads.current.forEach((pad) => pad?.clear())
            }}>Clear</button>
            <button type="button" className="tx-danger" disabled={busy} onClick={() => void submit()}>{busy ? 'Checking…' : 'Submit'}</button>
            <button type="button" className="tx-ghost" disabled={busy} onClick={() => onSkip(Math.round(elapsed * 10) / 10)}>Skip</button>
          </>
        )}
      </div>
    </section>
  )
}

function Results({
  dateStr,
  mode,
  onHome,
  onReplay,
}: {
  dateStr: string
  mode: DictationMode
  onHome: () => void
  onReplay: () => void
}) {
  const run = loadRun(dateStr, mode)
  const [open, setOpen] = useState<string | null>(null)
  if (!run) {
    return (
      <section className="tx-card">
        <p>No saved result for this day.</p>
        <button type="button" className="tx-primary" onClick={onReplay}>Play this day</button>
      </section>
    )
  }
  const summary = run.summary
  const score = totalScore(summary)
  return (
    <section>
      <div className="tx-card">
        <div className="tx-play-head">
          <span>听写 #{challengeNumber(dateStr)}{mode === 'primary' ? ' · Primary' : ''}</span>
          <span>{dateStr}</span>
        </div>
        <div className="tx-score">{summary.coreScore} / 700</div>
        {summary.hasBonus ? <p className="tx-note">Bonus {summary.bonusScore} · total {score}</p> : null}
        <div className="tx-stats">
          <div><strong>{summary.avgTime ? `${summary.avgTime}s` : '—'}</strong><span>Avg Time</span></div>
          <div><strong>{summary.masteryScore}/100</strong><span>Mastery</span></div>
          <div><strong>{summary.neatness == null ? '—' : `${summary.neatness}%`}</strong><span>Neatness</span></div>
        </div>
        <p className="tx-note">Mastery reflects pace, consistency on easier words, and bonuses on harder words. It sets Failing, Average, or Top within the grade. Neatness is cosmetic and does not change the score.</p>
        <h2 className="tx-grade">{summary.finalGrade}</h2>
        <p className="tx-sub">
          {summary.cnAge === 'Native Chinese' ? 'Native Chinese level' : `Equivalent to a native ${summary.cnAge}-year-old`}
        </p>
        <p className="tx-note">Reference standing: better than {summary.percentile}% of the grade curve.</p>
      </div>
      <div className="tx-card" style={{ marginTop: 12 }}>
        {run.results.map((result) => (
          <div className="tx-result" key={result.id}>
            <div className="tx-row">
              <div>
                <strong>{result.pinyin}</strong> · {result.sgLevel}
                <div className="tx-meaning">{result.meaning}</div>
              </div>
              <div className="tx-mini">
                {result.charResults.map((passed, index) => (
                  <i key={index} className={passed ? 'ok' : ''}>{passed ? '✓' : '✕'}</i>
                ))}
              </div>
              <button type="button" className="tx-chip" onClick={() => setOpen(open === result.id ? null : result.id)}>{result.word}</button>
              <div>
                <strong>{result.score} pts</strong>
                <div className="tx-meaning">{result.skipped ? 'Skip' : `${result.elapsedSec}s`}</div>
              </div>
            </div>
            {open === result.id ? <StrokePreview word={result.word} /> : null}
          </div>
        ))}
      </div>
      <div className="tx-actions">
        <button type="button" className="tx-ghost" onClick={onHome}>Home</button>
        <button type="button" className="tx-primary" onClick={onReplay}>Practice again</button>
      </div>
    </section>
  )
}

function StrokePreview({ word }: { word: string }) {
  const [frames, setFrames] = useState<Stroke[][]>([])
  useEffect(() => {
    let alive = true
    void Promise.all(Array.from(word).map((char) => loadStrokeMedians(char))).then((items) => {
      if (alive) setFrames(items.map((item) => item ?? []))
    })
    return () => {
      alive = false
    }
  }, [word])
  return (
    <div className="tx-boxes" style={{ marginTop: 8 }}>
      {frames.map((strokes, index) => (
        <svg key={index} viewBox="0 0 1024 1024" width="72" height="72" aria-label={`Stroke order ${index + 1}`}>
          {strokes.map((stroke, strokeIndex) => (
            <polyline
              key={strokeIndex}
              fill="none"
              stroke="currentColor"
              strokeWidth="48"
              strokeLinecap="round"
              points={stroke.map(([x, y]) => `${x},${y}`).join(' ')}
            />
          ))}
        </svg>
      ))}
    </div>
  )
}

function Replay({
  today,
  onBack,
  onPlay,
}: {
  today: string
  onBack: () => void
  onPlay: (dateStr: string, mode: DictationMode) => void
}) {
  const dates = []
  for (let cursor = today; cursor >= DICTATION_START; cursor = shiftDate(cursor, -1)) dates.push(cursor)
  const saved = new Set([...listSavedDates('daily'), ...listSavedDates('primary')])
  return (
    <section className="tx-card">
      <div className="tx-top">
        <button type="button" className="tx-back" onClick={onBack}>← Home</button>
        <strong>Daily Archive</strong>
      </div>
      <p className="tx-note">Play a missed day, or open a day you already finished.</p>
      {dates.map((dateStr) => (
        <div className="tx-row" key={dateStr} style={{ marginTop: 8 }}>
          <span>#{challengeNumber(dateStr)} · {dateStr}{saved.has(dateStr) ? ' · played' : ''}</span>
          <button type="button" className="tx-chip" onClick={() => onPlay(dateStr, 'daily')}>Daily</button>
          <button type="button" className="tx-chip" onClick={() => onPlay(dateStr, 'primary')}>Primary</button>
        </div>
      ))}
    </section>
  )
}

function SoloSurvival({ onBack }: { onBack: () => void }) {
  const [phase, setPhase] = useState<'intro' | 'countdown' | 'writing' | 'done'>('intro')
  const [wave, setWave] = useState(1)
  const [lives, setLives] = useState(SOLO_STARTING_LIVES)
  const [gold, setGold] = useState(0)
  const [meter, setMeter] = useState(0)
  const [word, setWord] = useState(() => pickSurvivalWord(1, []))
  const [used, setUsed] = useState<string[]>([])
  const [limit, setLimit] = useState(25)
  const [count, setCount] = useState(3)
  const [survived, setSurvived] = useState(0)
  const [times, setTimes] = useState<number[]>([])
  const best = loadSoloBest()

  useEffect(() => {
    if (phase !== 'countdown') return
    setCount(3)
    const started = Date.now()
    const timer = window.setInterval(() => {
      const left = Math.ceil((SURVIVAL_COUNTDOWN_MS - (Date.now() - started)) / 1000)
      setCount(Math.max(1, left))
      if (Date.now() - started >= SURVIVAL_COUNTDOWN_MS) {
        window.clearInterval(timer)
        setPhase('writing')
      }
    }, 100)
    return () => window.clearInterval(timer)
  }, [phase, wave])

  function startWave(nextWave: number, nextUsed: string[]) {
    const nextWord = pickSurvivalWord(nextWave, nextUsed)
    setWave(nextWave)
    setWord(nextWord)
    setUsed([...nextUsed, nextWord.id])
    setLimit(waveTimeSeconds(nextWave, nextWord.charCount, true))
    setPhase('countdown')
  }

  function failWave() {
    const nextLives = lives - 1
    setLives(nextLives)
    if (gold > 0) setGold((value) => Math.max(0, value - 1))
    if (nextLives <= 0) {
      const avg = times.length ? times.reduce((sum, value) => sum + value, 0) / times.length : null
      saveSoloBest(survived, avg)
      setPhase('done')
      return
    }
    startWave(wave + 1, used)
  }

  if (phase === 'intro') {
    return (
      <section className="tx-card">
        <button type="button" className="tx-back" onClick={onBack}>← Home</button>
        <p className="tx-hearts" aria-hidden="true">♥ ♥ ♡</p>
        <h1 className="tx-grade">Survival</h1>
        <p className="tx-sub">Single Player · Endless Waves</p>
        <ul>
          <li>2 starting lives</li>
          <li>Get extra lives from charging meter; shorter time = charge more</li>
          <li>Difficulty increases and time decreases overtime</li>
          <li>Timer stops decreasing from Wave 40 until Wave 100</li>
          <li>Survive as many waves as you can, all the best!</li>
        </ul>
        <button type="button" className="tx-primary" onClick={() => startWave(1, [])}>Start Survival</button>
        <p className="tx-note">Personal best: Wave {best.waves}</p>
      </section>
    )
  }

  if (phase === 'done') {
    return (
      <section className="tx-card">
        <p className="tx-kicker">SOLO SURVIVAL COMPLETE</p>
        <h2 className="tx-grade">Wave {survived}</h2>
        <button type="button" className="tx-primary" onClick={() => setPhase('intro')}>Back to Survival</button>
      </section>
    )
  }

  if (phase === 'countdown') {
    return (
      <section>
        <p className="tx-note">LIVES {'♥'.repeat(Math.max(0, lives))}</p>
        <div className="tx-card tx-countdown">
          <span>WAVE {wave}</span>
          <strong>Get Ready!</strong>
          <p>Time Limit: {limit}s</p>
          <em>{count}</em>
        </div>
      </section>
    )
  }

  return (
    <section>
      <div className="tx-card">
        <div className="tx-row"><span>LIVES</span><span className="tx-hearts">{'♥'.repeat(Math.max(0, lives - gold))}{'💛'.repeat(gold)}</span></div>
        <p className="tx-note">Extra Life Meter · {meter}%</p>
        <div className="tx-meter"><span style={{ width: `${meter}%` }} /></div>
      </div>
      <WordWriter
        key={`${wave}-${word.id}`}
        word={{ word: word.text, pinyin: word.pinyin, meaning: word.meaning, sentence: word.sentence }}
        index={wave - 1}
        total={wave}
        speak
        allowRetry
        autoStart
        timeLimitSec={limit}
        onSkip={() => failWave()}
        onGraded={(result, passed) => {
          if (!passed) return
          const elapsedMs = result.elapsedSec * 1000
          const remainingRatio = limit > 0 ? Math.max(0, (limit - result.elapsedSec) / limit) : 0
          const gain = meterCharge(remainingRatio, word.charCount, wave)
          let nextMeter = meter + gain
          let nextLives = lives
          let nextGold = gold
          if (nextMeter >= 100) {
            const gained = Math.floor(nextMeter / 100)
            nextMeter %= 100
            nextGold += gained
            nextLives += gained
          }
          setMeter(nextMeter)
          setLives(nextLives)
          setGold(nextGold)
          setSurvived(wave)
          setTimes((current) => [...current, elapsedMs])
          void paceTone(elapsedMs)
          startWave(wave + 1, used)
        }}
      />
    </section>
  )
}

function Multiplayer({ initialRoom, onBack }: { initialRoom: string; onBack: () => void }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState(initialRoom.toUpperCase())
  const [settings, setSettings] = useState<TxSettings>(DEFAULT_TX_SETTINGS)
  const [room, setRoom] = useState<TxRoomPublic | null>(null)
  const [selfId, setSelfId] = useState('')
  const [error, setError] = useState('')
  const [board, setBoard] = useState<{ ffa: Array<{ name: string; waves: number }>; team: Array<{ name: string; waves: number }> }>({ ffa: [], team: [] })
  const [boardMode, setBoardMode] = useState<'team' | 'ffa'>('team')

  useEffect(() => {
    void loadDictationBoard().then(setBoard)
    const socket = getSocket()
    const onState = (next: TxRoomPublic) => setRoom(next)
    socket.on('txState', onState)
    const session = loadTxSession()
    if (session) {
      void reconnectDictationRoom(session).then((result) => {
        if (result.ok) {
          setRoom(result.room)
          setSelfId(result.session.playerId)
        } else clearTxSession()
      })
    }
    return () => {
      socket.off('txState', onState)
    }
  }, [])

  const self = room?.players.find((player) => player.id === selfId)
  const isHost = Boolean(self?.isHost)

  async function enter(kind: 'create' | 'join') {
    setError('')
    const result = kind === 'create' ? await createDictationRoom(name, settings) : await joinDictationRoom(name, code)
    if (!result.ok) {
      setError(result.error)
      return
    }
    saveTxSession(result.session)
    setSelfId(result.session.playerId)
    setRoom(result.room)
  }

  if (!room) {
    const rows = boardMode === 'team' ? board.team : board.ffa
    return (
      <section>
        <button type="button" className="tx-back" onClick={onBack}>← Home</button>
        <div className="tx-card" style={{ marginTop: 12 }}>
          <h1 className="tx-grade">Multiplayer</h1>
          <label className="tx-field">Name<input value={name} maxLength={16} onChange={(event) => setName(event.target.value)} /></label>
          <label className="tx-field">
            Game mode
            <select value={settings.gameMode} onChange={(event) => setSettings({ ...settings, gameMode: event.target.value === 'team' ? 'team' : 'ffa' })}>
              <option value="ffa">Survival FFA</option>
              <option value="team">Survival Team</option>
            </select>
          </label>
          <button type="button" className="tx-primary" onClick={() => void enter('create')}>Create Room</button>
          <label className="tx-field">4-letter room code<input value={code} maxLength={4} onChange={(event) => setCode(event.target.value.toUpperCase())} /></label>
          <button type="button" className="tx-ghost" onClick={() => void enter('join')}>Join</button>
          {error ? <p className="tx-error">{error}</p> : null}
        </div>
        <div className="tx-board">
          <strong>Leaderboard · Top 5</strong>
          <div className="tx-actions">
            <button type="button" className="tx-chip" onClick={() => setBoardMode('team')}>Team</button>
            <button type="button" className="tx-chip" onClick={() => setBoardMode('ffa')}>FFA</button>
          </div>
          <ol>
            {rows.length === 0 ? <li>No finished matches yet.</li> : rows.map((entry, index) => (
              <li key={`${entry.name}-${index}`}><span>#{index + 1} {entry.name}</span><span>Wave {entry.waves}</span></li>
            ))}
          </ol>
        </div>
      </section>
    )
  }

  if (room.phase === 'lobby') {
    return (
      <section className="tx-card">
        <p className="tx-note">Room code</p>
        <h2 className="tx-grade">{room.code}</h2>
        <p className="tx-note">Players {room.players.length} / {TX_MAX_PLAYERS}</p>
        {room.players.map((player) => <p key={player.id}>{player.name}{player.isHost ? ' · host' : ''}</p>)}
        {isHost ? (
          <>
            <label className="tx-field">
              Mode
              <select
                value={room.settings.gameMode}
                onChange={(event) => {
                  const gameMode = event.target.value === 'team' ? 'team' : 'ffa'
                  setRoom({ ...room, settings: { ...room.settings, gameMode } })
                  updateDictationSettings({ gameMode })
                }}
              >
                <option value="ffa">FFA</option>
                <option value="team">Team</option>
              </select>
            </label>
            <label className="tx-field">
              Starting lives
              <input
                type="number"
                min={1}
                max={5}
                value={room.settings.startingLives}
                onChange={(event) => updateDictationSettings({ startingLives: Number(event.target.value) })}
              />
            </label>
            <button type="button" className="tx-primary" onClick={startDictationMatch}>Start Match</button>
          </>
        ) : <p className="tx-note">Waiting for the host to start…</p>}
        <button type="button" className="tx-ghost" onClick={() => {
          leaveDictationRoom()
          clearTxSession()
          setRoom(null)
        }}>Leave</button>
      </section>
    )
  }

  if (room.phase === 'finished') {
    return (
      <section className="tx-card">
        <h2 className="tx-grade">Wave {room.waves}</h2>
        {room.players.map((player) => <p key={player.id}>{player.name}: wave {player.roundsSurvived}</p>)}
        {isHost ? <button type="button" className="tx-primary" onClick={againDictation}>Back to lobby</button> : <p className="tx-note">Waiting for host…</p>}
      </section>
    )
  }

  if (room.phase === 'countdown') {
    return <MatchCountdown room={room} />
  }

  const word = room.word
  if (!word) return null
  const limit = Math.max(1, Math.round(room.durationMs / 1000))

  return (
    <section>
      <div className="tx-card tx-roster">
        {room.players.map((player) => (
          <div className="tx-row" key={player.id}>
            <span>{player.name}</span>
            <span>{player.eliminated ? 'out' : `${'♥'.repeat(player.lives)}${player.passedRound ? ' ✓' : ''}`}</span>
          </div>
        ))}
        <p className="tx-note">Extra Life Meter · {self?.recovery ?? 0}%</p>
        <div className="tx-meter"><span style={{ width: `${self?.recovery ?? 0}%` }} /></div>
        {self?.eliminated && room.settings.gameMode === 'team' ? (
          <button type="button" className="tx-ghost" onClick={cheerDictation}>Cheer</button>
        ) : null}
      </div>
      {self?.eliminated || self?.passedRound ? (
        <p className="tx-note">Waiting for other players to finish…</p>
      ) : (
        <WordWriter
          key={`${room.round}-${word.id}`}
          word={{ word: word.text, pinyin: word.pinyin, meaning: word.meaning, sentence: word.sentence }}
          index={room.round - 1}
          total={room.round}
          speak
          allowRetry
          autoStart
          timeLimitSec={limit}
          onSkip={() => skipDictationRound(room.round)}
          onGraded={(result, passed) => {
            if (passed) passDictationRound(room.round, result.elapsedSec * 1000)
          }}
        />
      )}
    </section>
  )
}

function MatchCountdown({ room }: { room: TxRoomPublic }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 200)
    return () => window.clearInterval(timer)
  }, [])
  const left = Math.max(0, (room.endsAt ?? now) - now)
  return (
    <section className="tx-card tx-countdown">
      <span>WAVE {room.round}</span>
      <strong>Get Ready!</strong>
      <p>{room.word?.pinyin}</p>
      <em>{Math.max(1, Math.ceil(left / 1000))}</em>
    </section>
  )
}
