import { useEffect, useMemo, useRef, useState } from 'react'
import {
  getAlgorithmWorking,
  isAlgorithmComplete,
} from '../../shared/algorithm.ts'
import {
  OPERATION_SYMBOLS,
  type AnswerPayload,
  type Operation,
} from '../../shared/types.ts'

interface AlgorithmBoardProps {
  operation: Operation
  left: number
  right: number
  prompt: string
  locked: boolean
  reveal: boolean
  onSubmit: (payload: AnswerPayload) => void
}

function emptySlots(width: number): Array<number | null> {
  return Array.from({ length: width }, () => null)
}

function parseMark(raw: string, maxDigits: number): number | null {
  const digits = raw.replace(/\D/g, '').slice(0, maxDigits)
  if (digits.length === 0) return null
  return Number(digits)
}

export function AlgorithmBoard({
  operation,
  left,
  right,
  prompt,
  locked,
  reveal,
  onSubmit,
}: AlgorithmBoardProps) {
  const working = useMemo(
    () => getAlgorithmWorking(operation, left, right),
    [operation, left, right],
  )
  const width = working?.width ?? 1
  const [marks, setMarks] = useState(() => emptySlots(width))
  const [digits, setDigits] = useState(() => emptySlots(width))
  const markRefs = useRef<Array<HTMLInputElement | null>>([])
  const digitRefs = useRef<Array<HTMLInputElement | null>>([])

  useEffect(() => {
    setMarks(emptySlots(width))
    setDigits(emptySlots(width))
  }, [width, left, right, operation])

  useEffect(() => {
    if (reveal || locked) return
    const firstAnswer = working?.answerDigits.findLastIndex((digit) => digit != null) ?? width - 1
    digitRefs.current[firstAnswer]?.focus()
  }, [reveal, locked, width, working, left, right])

  if (!working) return null

  const shownMarks = reveal ? working.marks : marks
  const shownDigits = reveal ? working.answerDigits : digits
  const complete = isAlgorithmComplete(operation, left, right, marks, digits)
  const markLimit = operation === 'sub' ? 2 : 1
  const renameLabel = 'Rename'

  function updateMark(index: number, raw: string) {
    const value = parseMark(raw, markLimit)
    setMarks((current) => {
      const next = [...current]
      next[index] = value
      return next
    })
    if (operation === 'add' && raw.replace(/\D/g, '').length === 1 && index > 0) {
      markRefs.current[index - 1]?.focus()
    }
  }

  function updateDigit(index: number, raw: string) {
    const value = parseMark(raw, 1)
    setDigits((current) => {
      const next = [...current]
      next[index] = value
      return next
    })
    if (raw.replace(/\D/g, '').length === 1 && index > 0) {
      digitRefs.current[index - 1]?.focus()
    }
  }

  function submit() {
    if (locked || reveal || !complete) return
    const answer = Number(digits.map((digit) => digit ?? '').join(''))
    onSubmit({ answer, marks, digits })
  }

  return (
    <form
      className="algorithm-board"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <div className="algorithm" aria-label={`${prompt} = ?`}>
        <div
          className="algorithm-grid algorithm-work"
          style={{ gridTemplateColumns: `auto repeat(${width}, minmax(2.1rem, auto))` }}
        >
          <span className="algorithm-row-label">{renameLabel}</span>
          {shownMarks.map((mark, index) => {
            const hideCarryBox = operation === 'add' && index === width - 1
            if (hideCarryBox) {
              return <span key={`mark-${index}`} />
            }
            if (reveal || locked) {
              return (
                <span key={`mark-${index}`} className="algorithm-mark">
                  {mark ?? ''}
                </span>
              )
            }
            return (
              <input
                key={`mark-${index}`}
                ref={(node) => {
                  markRefs.current[index] = node
                }}
                className={`algorithm-cell algorithm-mark-input ${operation === 'sub' ? 'wide' : ''}`}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={markLimit}
                value={mark ?? ''}
                aria-label={`${renameLabel} for column ${width - index}`}
                onChange={(event) => updateMark(index, event.target.value)}
              />
            )
          })}

          <span />
          {working.leftDigits.map((digit, index) => (
            <span key={`left-${index}`} className="algorithm-digit">
              {digit ?? ''}
            </span>
          ))}

          <span className="algorithm-op">{OPERATION_SYMBOLS[operation]}</span>
          {working.rightDigits.map((digit, index) => (
            <span key={`right-${index}`} className="algorithm-digit">
              {digit ?? ''}
            </span>
          ))}
        </div>
        <div className="algorithm-line" />
        <div
          className="algorithm-grid algorithm-answer-row"
          style={{ gridTemplateColumns: `auto repeat(${width}, minmax(2.1rem, auto))` }}
        >
          <span />
          {shownDigits.map((digit, index) => {
            const needed = working.answerDigits[index] != null
            if (!needed) {
              return <span key={`answer-${index}`} />
            }
            if (reveal || locked) {
              return (
                <span key={`answer-${index}`} className="algorithm-digit algorithm-answer-digit">
                  {digit ?? ''}
                </span>
              )
            }
            return (
              <input
                key={`answer-${index}`}
                ref={(node) => {
                  digitRefs.current[index] = node
                }}
                className="algorithm-cell algorithm-answer-input"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={1}
                value={digit ?? ''}
                aria-label={`Answer digit ${width - index}`}
                onChange={(event) => updateDigit(index, event.target.value)}
              />
            )
          })}
        </div>
      </div>
      {reveal ? null : (
        <>
          <button type="submit" className="primary-btn" disabled={locked || !complete}>
            Submit
          </button>
          <p className="hint">Write every rename, then fill the answer from right to left.</p>
        </>
      )}
    </form>
  )
}
