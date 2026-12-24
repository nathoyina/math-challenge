interface TimerBarProps {
  remainingMs: number
  durationMs: number
}

export function TimerBar({ remainingMs, durationMs }: TimerBarProps) {
  const clamped = Math.max(0, remainingMs)
  const progress = durationMs === 0 ? 0 : (clamped / durationMs) * 100
  const seconds = Math.ceil(clamped / 1000)
  const urgent = seconds <= 3

  return (
    <div className={`timer-bar ${urgent ? 'urgent' : ''}`} aria-live="polite">
      <div className="timer-bar-meta">
        <span>Time left</span>
        <strong>{seconds}s</strong>
      </div>
      <div className="timer-track">
        <div className="timer-fill" style={{ width: `${progress}%` }} />
      </div>
    </div>
  )
}
