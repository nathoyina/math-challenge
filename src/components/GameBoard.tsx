import { useEffect, useRef, useState } from 'react'
import {
  OPERATION_LABELS,
  type AnswerPayload,
  type PlayerPublic,
  type QuestionPublic,
  type RevealPublic,
  type RoomPhase,
} from '../../shared/types.ts'
import { AlgorithmBoard } from './AlgorithmBoard.tsx'
import { Equation } from './Equation.tsx'
import { PlayerList } from './PlayerList.tsx'
import { TimerBar } from './TimerBar.tsx'

interface GameBoardProps {
  phase: RoomPhase
  question: QuestionPublic | null
  reveal: RevealPublic | null
  countdownEndsAt: number | null
  now: number
  players: PlayerPublic[]
  selfId?: string
  locked: boolean
  onSubmit: (payload: AnswerPayload) => void
}

export function GameBoard({
  phase,
  question,
  reveal,
  countdownEndsAt,
  now,
  players,
  selfId,
  locked,
  onSubmit,
}: GameBoardProps) {
  const questionKey = `${phase}-${question?.index ?? 'none'}`
  const [draftState, setDraftState] = useState({ key: questionKey, value: '' })
  const draft = draftState.key === questionKey ? draftState.value : ''
  const inputRef = useRef<HTMLInputElement>(null)
  const algorithm = question?.layout === 'algorithm'

  function setDraft(value: string) {
    setDraftState({
      key: questionKey,
      value: value.replace(/\D/g, '').slice(0, 6),
    })
  }

  useEffect(() => {
    if (phase === 'question' && !locked && !algorithm) {
      inputRef.current?.focus()
    }
  }, [phase, locked, algorithm, question?.index])

  const remainingMs = question ? Math.max(0, question.endsAt - now) : 0
  const countdown = countdownEndsAt ? Math.max(0, Math.ceil((countdownEndsAt - now) / 1000)) : 0
  const answeredCount = players.filter((player) => player.answered).length

  function submitInline() {
    if (!locked && draft.length > 0) onSubmit({ answer: Number(draft) })
  }

  return (
    <section className="game-board">
      {phase === 'countdown' ? (
        <div className="countdown-stage">
          <p>Get ready</p>
          <strong>{countdown || 1}</strong>
        </div>
      ) : null}

      {question && (phase === 'question' || phase === 'reveal') ? (
        <>
          <div className="question-meta">
            <span>
              Question {question.index + 1} of {question.total}
            </span>
            <span>{OPERATION_LABELS[question.operation]}</span>
          </div>
          {phase === 'question' ? (
            <TimerBar remainingMs={remainingMs} durationMs={question.durationMs} />
          ) : (
            <div className="reveal-banner">
              Answer: <strong>{reveal?.answer}</strong>
            </div>
          )}
          {algorithm ? (
            <AlgorithmBoard
              key={question.index}
              operation={question.operation}
              left={question.left}
              right={question.right}
              prompt={question.prompt}
              locked={locked}
              reveal={phase === 'reveal'}
              onSubmit={onSubmit}
            />
          ) : (
            <Equation
              prompt={question.prompt}
              operation={question.operation}
              layout={question.layout ?? 'inline'}
              left={question.left}
              right={question.right}
            />
          )}
          {phase === 'question' && !algorithm ? (
            <form
              className="answer-form"
              onSubmit={(event) => {
                event.preventDefault()
                submitInline()
              }}
            >
              <input
                ref={inputRef}
                className="answer-input"
                value={draft}
                disabled={locked}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                placeholder={locked ? 'Locked in' : 'Type your answer'}
                aria-label="Your answer"
                onChange={(event) => setDraft(event.target.value)}
              />
              <button type="submit" className="primary-btn" disabled={locked || draft.length === 0}>
                Submit
              </button>
              <p className="hint">Use your computer or phone keyboard. Press Enter or Submit.</p>
            </form>
          ) : null}
          {phase === 'reveal' ? <p className="reveal-copy">Next question coming up…</p> : null}
        </>
      ) : null}

      <div className="board-head">
        <h2>Leaderboard</h2>
        {phase === 'question' ? (
          <span>
            {answeredCount}/{players.length} answered
          </span>
        ) : null}
      </div>
      <PlayerList players={players} phase={phase} selfId={selfId} />
    </section>
  )
}
