import { OPERATION_SYMBOLS, type Operation, type QuestionLayout } from '../../shared/types.ts'

interface EquationProps {
  prompt: string
  operation: Operation
  layout: QuestionLayout
  left: number
  right: number
}

export function Equation({ prompt, operation, layout, left, right }: EquationProps) {
  if (layout !== 'algorithm') {
    return (
      <p className="equation">
        {prompt} <span>= ?</span>
      </p>
    )
  }

  const leftDigits = String(left).split('')
  const rightDigits = String(right).split('')
  const width = Math.max(leftDigits.length, rightDigits.length)
  const leftPad = width - leftDigits.length
  const rightPad = width - rightDigits.length

  return (
    <div className="algorithm" aria-label={`${prompt} = ?`}>
      <div
        className="algorithm-grid"
        style={{ gridTemplateColumns: `auto repeat(${width}, minmax(0.7em, auto))` }}
      >
        <span />
        {Array.from({ length: leftPad }, (_, index) => (
          <span key={`left-pad-${index}`} />
        ))}
        {leftDigits.map((digit, index) => (
          <span key={`left-${index}`} className="algorithm-digit">
            {digit}
          </span>
        ))}
        <span className="algorithm-op">{OPERATION_SYMBOLS[operation]}</span>
        {Array.from({ length: rightPad }, (_, index) => (
          <span key={`right-pad-${index}`} />
        ))}
        {rightDigits.map((digit, index) => (
          <span key={`right-${index}`} className="algorithm-digit">
            {digit}
          </span>
        ))}
      </div>
      <div className="algorithm-line" />
      <div className="algorithm-unknown">?</div>
    </div>
  )
}
