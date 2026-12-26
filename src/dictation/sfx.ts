const MUTE_KEY = 'dictation-muted'

export function isDictationMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

export function toggleDictationMuted(): boolean {
  const next = !isDictationMuted()
  try {
    localStorage.setItem(MUTE_KEY, next ? '1' : '0')
  } catch {
    // Ignore storage failures.
  }
  return next
}

function tone(frequency: number, duration: number, type: OscillatorType = 'sine') {
  if (isDictationMuted() || typeof window === 'undefined') return
  const AudioCtx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return
  const ctx = new AudioCtx()
  const oscillator = ctx.createOscillator()
  const gain = ctx.createGain()
  oscillator.type = type
  oscillator.frequency.value = frequency
  gain.gain.value = 0.05
  oscillator.connect(gain)
  gain.connect(ctx.destination)
  oscillator.start()
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration)
  oscillator.stop(ctx.currentTime + duration)
  window.setTimeout(() => void ctx.close(), duration * 1000 + 40)
}

export function playPass(): void {
  tone(660, 0.12)
  window.setTimeout(() => tone(880, 0.14), 90)
}

export function playPartial(): void {
  tone(520, 0.16, 'triangle')
}

export function playFail(): void {
  tone(180, 0.18, 'sawtooth')
}
