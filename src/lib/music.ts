const MUTE_KEY = 'mathrush-muted'

type Step = { melody?: number; bass?: number; hat?: boolean }

type MusicEngine = {
  context: AudioContext | null
  master: GainNode | null
  timer: number | null
  step: number
  nextTime: number
  started: boolean
  muted: boolean
}

const TEMPO = 110
const STEPS: Step[] = [
  { melody: 523.25, bass: 130.81, hat: true },
  { melody: 659.25, hat: true },
  { melody: 783.99, bass: 164.81, hat: true },
  { melody: 659.25, hat: true },
  { melody: 587.33, bass: 146.83, hat: true },
  { melody: 698.46, hat: true },
  { melody: 880.0, bass: 174.61, hat: true },
  { melody: 783.99, hat: true },
  { melody: 659.25, bass: 130.81, hat: true },
  { melody: 783.99, hat: true },
  { melody: 987.77, bass: 196.0, hat: true },
  { melody: 880.0, hat: true },
  { melody: 783.99, bass: 174.61, hat: true },
  { melody: 659.25, hat: true },
  { melody: 587.33, bass: 146.83, hat: true },
  { melody: 523.25, hat: true },
]

const globalMusic = globalThis as typeof globalThis & {
  __mathRushMusic?: MusicEngine
  __mathRushContexts?: Set<AudioContext>
  __mathRushStartToken?: number
}

function contextBag(): Set<AudioContext> {
  if (!globalMusic.__mathRushContexts) {
    globalMusic.__mathRushContexts = new Set()
  }
  return globalMusic.__mathRushContexts
}

function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

function saveMuted(next: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, next ? '1' : '0')
  } catch {
    // Ignore storage failures; mute still works for this session.
  }
}

function createEngine(): MusicEngine {
  return {
    context: null,
    master: null,
    timer: null,
    step: 0,
    nextTime: 0,
    started: false,
    muted: loadMuted(),
  }
}

function closeContext(context: AudioContext): void {
  if (context.state !== 'closed') {
    void context.close()
  }
  contextBag().delete(context)
}

function stopEngine(target: MusicEngine): void {
  if (target.timer != null) {
    window.clearInterval(target.timer)
    target.timer = null
  }
  target.started = false
  if (target.master && target.context) {
    target.master.gain.cancelScheduledValues(target.context.currentTime)
    target.master.gain.setValueAtTime(0, target.context.currentTime)
  }
  if (target.context) closeContext(target.context)
  target.context = null
  target.master = null
}

function closeAllContexts(): void {
  for (const context of [...contextBag()]) {
    closeContext(context)
  }
}

if (globalMusic.__mathRushMusic) {
  stopEngine(globalMusic.__mathRushMusic)
}

const engine = createEngine()
globalMusic.__mathRushMusic = engine
let startToken = globalMusic.__mathRushStartToken ?? 0

function bumpStartToken(): number {
  startToken += 1
  globalMusic.__mathRushStartToken = startToken
  return startToken
}

function ensureContext(): AudioContext {
  if (!engine.context || engine.context.state === 'closed') {
    engine.context = new AudioContext()
    contextBag().add(engine.context)
    engine.master = engine.context.createGain()
    engine.master.gain.value = engine.muted ? 0 : 0.07
    engine.master.connect(engine.context.destination)
  }
  return engine.context
}

function applyGain(): void {
  if (!engine.master) return
  engine.master.gain.value = engine.muted ? 0 : 0.07
}

function tone(
  time: number,
  frequency: number,
  duration: number,
  type: OscillatorType,
  volume: number,
): void {
  if (!engine.context || !engine.master || engine.muted) return
  const oscillator = engine.context.createOscillator()
  const gain = engine.context.createGain()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, time)
  gain.gain.setValueAtTime(0.0001, time)
  gain.gain.exponentialRampToValueAtTime(volume, time + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration)
  oscillator.connect(gain)
  gain.connect(engine.master)
  oscillator.start(time)
  oscillator.stop(time + duration + 0.02)
}

function hat(time: number): void {
  if (!engine.context || !engine.master || engine.muted) return
  const buffer = engine.context.createBuffer(1, Math.floor(engine.context.sampleRate * 0.04), engine.context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / data.length)
  }
  const source = engine.context.createBufferSource()
  const filter = engine.context.createBiquadFilter()
  const gain = engine.context.createGain()
  source.buffer = buffer
  filter.type = 'highpass'
  filter.frequency.value = 6000
  gain.gain.value = 0.18
  source.connect(filter)
  filter.connect(gain)
  gain.connect(engine.master)
  source.start(time)
}

function schedule(): void {
  if (!engine.context || engine.muted) return
  const stepDuration = 60 / TEMPO / 2
  while (engine.nextTime < engine.context.currentTime + 0.2) {
    const current = STEPS[engine.step % STEPS.length]!
    if (current.melody) tone(engine.nextTime, current.melody, stepDuration * 0.9, 'square', 0.22)
    if (current.bass) tone(engine.nextTime, current.bass, stepDuration * 1.6, 'triangle', 0.35)
    if (current.hat) hat(engine.nextTime)
    engine.nextTime += stepDuration
    engine.step += 1
  }
}

function stopScheduler(): void {
  if (engine.timer != null) {
    window.clearInterval(engine.timer)
    engine.timer = null
  }
  engine.started = false
}

function silence(): void {
  engine.muted = true
  stopScheduler()
  applyGain()
  stopEngine(engine)
  closeAllContexts()
}

export function isMusicMuted(): boolean {
  return engine.muted
}

export async function startMusic(): Promise<void> {
  if (engine.muted) return
  const token = startToken
  const audio = ensureContext()
  if (audio.state === 'suspended') {
    try {
      await audio.resume()
    } catch {
      return
    }
  }
  if (engine.muted || token !== startToken || audio.state === 'closed') {
    if (engine.muted) silence()
    return
  }
  applyGain()
  if (engine.started) return
  engine.started = true
  engine.nextTime = audio.currentTime + 0.05
  schedule()
  engine.timer = window.setInterval(schedule, 80)
}

export function setMusicMuted(next: boolean): void {
  engine.muted = next
  saveMuted(next)
  bumpStartToken()
  if (next) {
    silence()
    return
  }
  void startMusic()
}

export function toggleMusicMuted(): boolean {
  setMusicMuted(!engine.muted)
  return engine.muted
}

export function stopMusic(): void {
  stopScheduler()
}

function onStorage(event: StorageEvent): void {
  if (event.key !== MUTE_KEY) return
  setMusicMuted(event.newValue === '1')
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', onStorage)
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.removeEventListener('storage', onStorage)
    stopEngine(engine)
  })
}
