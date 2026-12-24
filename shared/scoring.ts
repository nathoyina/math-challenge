export function scoreAnswer(
  correct: boolean,
  elapsedMs: number,
  durationMs: number,
): number {
  if (!correct) return 0
  const remaining = Math.max(0, durationMs - elapsedMs)
  const speed = durationMs === 0 ? 0 : remaining / durationMs
  return Math.round(200 + 800 * speed)
}

export function formatSeconds(ms: number): string {
  return (ms / 1000).toFixed(2)
}
