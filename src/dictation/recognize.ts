export type StrokePoint = [number, number]
export type Stroke = StrokePoint[]

export interface LookupMatch {
  hanzi: string
  score: number
}

export interface CharGradeResult {
  passed: boolean
  neatness: number | null
  reason: string | null
}

interface Pending {
  resolve: (matches: LookupMatch[]) => void
  reject: (error: Error) => void
  timer: number
}

let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, Pending>()
const strokeCountCache = new Map<string, number | null>()
const medianCache = new Map<string, Stroke[] | null>()

function resetWorker(reason: string) {
  if (worker) {
    worker.terminate()
    worker = null
  }
  for (const [, item] of pending) {
    window.clearTimeout(item.timer)
    item.reject(new Error(reason))
  }
  pending.clear()
}

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker('/hanzi_lookup/worker.js')
    worker.onmessage = (event: MessageEvent) => {
      const { id, ok, matches, error } = event.data || {}
      const item = pending.get(id)
      if (!item) return
      window.clearTimeout(item.timer)
      pending.delete(id)
      if (ok) item.resolve(Array.isArray(matches) ? matches : [])
      else item.reject(new Error(error || 'Hanzi lookup failed'))
    }
    worker.onerror = () => resetWorker('Hanzi lookup worker error')
  }
  return worker
}

function callWorker(payload: Record<string, unknown>, timeoutMs: number): Promise<LookupMatch[]> {
  return new Promise((resolve, reject) => {
    const id = nextId
    nextId += 1
    const timer = window.setTimeout(() => {
      if (pending.has(id)) resetWorker('Hanzi lookup timed out')
    }, timeoutMs)
    pending.set(id, { resolve, reject, timer })
    try {
      getWorker().postMessage({ id, ...payload })
    } catch (error) {
      window.clearTimeout(timer)
      pending.delete(id)
      reject(error instanceof Error ? error : new Error('Lookup failed'))
    }
  })
}

export function warmLookup(): void {
  void callWorker({ type: 'init' }, 8000).catch(() => undefined)
}

export function normalizeStrokes(strokes: Stroke[]): Stroke[] {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const stroke of strokes) {
    for (const [x, y] of stroke) {
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return []
  const pad = 20
  const span = 235 - pad
  const width = maxX - minX
  const height = maxY - minY
  const scale = span / Math.max(width, height, 1)
  const offsetX = pad + (span - width * scale) / 2
  const offsetY = pad + (span - height * scale) / 2
  return strokes
    .filter((stroke) => stroke.length > 0)
    .map((stroke) =>
      stroke.map(([x, y]) => [
        Math.max(0, Math.min(255, Math.round((x - minX) * scale + offsetX))),
        Math.max(0, Math.min(255, Math.round((y - minY) * scale + offsetY))),
      ]),
    )
}

async function lookup(strokes: Stroke[], limit = 40): Promise<LookupMatch[]> {
  const normalized = normalizeStrokes(strokes)
  if (normalized.length === 0) return []
  try {
    return await callWorker({ type: 'lookup', strokes: normalized, limit }, 4500)
  } catch {
    resetWorker('Retrying hanzi lookup')
    return callWorker({ type: 'lookup', strokes: normalized, limit }, 6000)
  }
}

function rankRules(strokeCount: number): { maxRank: number; minRel: number } {
  if (strokeCount <= 5) return { maxRank: 30, minRel: 0.5 }
  if (strokeCount <= 11) return { maxRank: 20, minRel: 0.55 }
  return { maxRank: 12, minRel: 0.55 }
}

function strokeCountOk(drawn: number, expected: number | null): boolean {
  if (expected == null) return true
  if (expected === 1) return drawn >= 1 && drawn <= 2
  if (expected <= 3) return drawn >= expected - 1 && drawn <= expected + 1
  if (expected <= 7) return drawn >= expected - 1 && drawn <= expected + 2
  if (expected <= 15) return drawn >= expected - 2 && drawn <= expected + 2
  return drawn >= expected - 2 && drawn <= expected + 3
}

function acceptMatch(
  matches: LookupMatch[],
  expected: string,
  drawnStrokes: number,
): { ok: boolean; rank: number | null; targetScore: number | null; bestScore: number | null; reason: string | null } {
  if (matches.length === 0) {
    return { ok: false, rank: null, targetScore: null, bestScore: null, reason: 'no_matches' }
  }
  const best = Number(matches[0]?.score) || 0
  const index = matches.findIndex((match) => match.hanzi === expected)
  const target = index >= 0 ? Number(matches[index]?.score) || 0 : null
  const rank = index >= 0 ? index + 1 : null
  const rules = rankRules(drawnStrokes)
  const floor = Math.max(0.45, drawnStrokes * 0.35)
  const relativeToStrokes = drawnStrokes > 0 && target != null ? target / drawnStrokes : 0
  const override = rank != null && rank < 25 && best > 0 && (target ?? 0) >= best * 0.75 && relativeToStrokes >= 0.78
  if (rank == null || (rank > rules.maxRank && !override)) {
    return { ok: false, rank, targetScore: target, bestScore: best, reason: 'rank_cutoff' }
  }
  if (best <= 0 || target == null || target < best * rules.minRel) {
    return { ok: false, rank, targetScore: target, bestScore: best, reason: 'low_relative_score' }
  }
  if (target < floor) {
    return { ok: false, rank, targetScore: target, bestScore: best, reason: 'below_abs_floor' }
  }
  return { ok: true, rank, targetScore: target, bestScore: best, reason: null }
}

async function expectedStrokeCount(char: string): Promise<number | null> {
  if (strokeCountCache.has(char)) return strokeCountCache.get(char) ?? null
  const medians = await loadMedians(char)
  const count = medians ? medians.length : null
  strokeCountCache.set(char, count)
  return count
}

async function loadMedians(char: string): Promise<Stroke[] | null> {
  if (medianCache.has(char)) return medianCache.get(char) ?? null
  try {
    const response = await fetch(`https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/${encodeURIComponent(char)}.json`, {
      signal: AbortSignal.timeout(1200),
    })
    if (!response.ok) {
      if (response.status === 404) medianCache.set(char, null)
      return null
    }
    const data = (await response.json()) as { medians?: number[][][] }
    const medians = Array.isArray(data.medians)
      ? data.medians.map((stroke) =>
          stroke.map(([x, y]) => [Number(x) || 0, 1024 - (Number(y) || 0)] as StrokePoint),
        )
      : null
    medianCache.set(char, medians)
    return medians
  } catch {
    return null
  }
}

function resample(stroke: Stroke, count: number): Stroke {
  if (stroke.length === 0) return []
  if (stroke.length === 1) return Array.from({ length: count }, () => stroke[0])
  const lengths = [0]
  for (let i = 1; i < stroke.length; i += 1) {
    const [x1, y1] = stroke[i - 1]
    const [x2, y2] = stroke[i]
    lengths.push(lengths[i - 1] + Math.hypot(x2 - x1, y2 - y1))
  }
  const total = lengths[lengths.length - 1] || 1
  const points: Stroke = []
  for (let i = 0; i < count; i += 1) {
    const target = (total * i) / (count - 1)
    let index = 1
    while (index < lengths.length - 1 && lengths[index] < target) index += 1
    const start = lengths[index - 1]
    const end = lengths[index]
    const span = end - start || 1
    const t = (target - start) / span
    const [x1, y1] = stroke[index - 1]
    const [x2, y2] = stroke[index]
    points.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t])
  }
  return points
}

function unitBox(strokes: Stroke[]): Stroke[] {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const stroke of strokes) {
    for (const [x, y] of stroke) {
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
  }
  const scale = 1 / Math.max(maxX - minX, maxY - minY, 1)
  return strokes.map((stroke) => stroke.map(([x, y]) => [(x - minX) * scale, (y - minY) * scale]))
}

function strokeDistance(a: Stroke, b: Stroke): number {
  const left = resample(a, 12)
  const right = resample(b, 12)
  let sum = 0
  for (let i = 0; i < left.length; i += 1) {
    sum += Math.hypot(left[i][0] - right[i][0], left[i][1] - right[i][1])
  }
  return sum / left.length
}

function visualScore(drawn: Stroke[], expected: Stroke[]): number {
  if (drawn.length === 0 || expected.length === 0) return 0
  const user = unitBox(drawn)
  const model = unitBox(expected)
  const used = new Set<number>()
  let total = 0
  for (const stroke of user) {
    let best = Infinity
    let bestIndex = -1
    model.forEach((candidate, index) => {
      if (used.has(index)) return
      const forward = strokeDistance(stroke, candidate)
      const backward = strokeDistance(stroke, [...candidate].reverse())
      const distance = Math.min(forward, backward * 1.15)
      if (distance < best) {
        best = distance
        bestIndex = index
      }
    })
    if (bestIndex >= 0) used.add(bestIndex)
    total += Number.isFinite(best) ? best : 1
  }
  const countGap = Math.abs(user.length - model.length) / Math.max(user.length, model.length)
  const average = total / user.length
  return Math.max(0, 1 - average * 2.4 - countGap * 0.35)
}

function pathLength(stroke: Stroke): number {
  let length = 0
  for (let i = 1; i < stroke.length; i += 1) {
    length += Math.hypot(stroke[i][0] - stroke[i - 1][0], stroke[i][1] - stroke[i - 1][1])
  }
  return length
}

function looksLikeYi(strokes: Stroke[]): boolean {
  if (strokes.length < 1 || strokes.length > 2) return false
  const stroke = strokes.length === 2 && pathLength(strokes[1]) < pathLength(strokes[0]) * 0.2 ? strokes[0] : strokes[0]
  if (!stroke || stroke.length < 2) return false
  const xs = stroke.map((point) => point[0])
  const ys = stroke.map((point) => point[1])
  const width = Math.max(...xs) - Math.min(...xs)
  const height = Math.max(...ys) - Math.min(...ys)
  return width > 40 && height < width * 0.45
}

function smoothnessScore(strokes: Stroke[]): number {
  if (strokes.length === 0) return 10
  let wobble = 0
  let samples = 0
  for (const stroke of strokes) {
    if (stroke.length < 4) continue
    for (let i = 2; i < stroke.length; i += 1) {
      const ax = stroke[i - 1][0] - stroke[i - 2][0]
      const ay = stroke[i - 1][1] - stroke[i - 2][1]
      const bx = stroke[i][0] - stroke[i - 1][0]
      const by = stroke[i][1] - stroke[i - 1][1]
      const cross = ax * by - ay * bx
      const dot = ax * bx + ay * by
      wobble += Math.abs(Math.atan2(cross, dot))
      samples += 1
    }
  }
  if (samples === 0) return 12
  const average = wobble / samples
  return Math.max(4, Math.min(20, Math.round(20 - average * 18)))
}

function placementScore(strokes: Stroke[]): number {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const stroke of strokes) {
    for (const [x, y] of stroke) {
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
  }
  if (!Number.isFinite(minX)) return 10
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const centerDistance = Math.hypot(cx - 127.5, cy - 127.5) / 127.5
  const center = centerDistance <= 0.08 ? 10 : Math.max(1, 10 - ((centerDistance - 0.08) / 0.38) * 9)
  const size = Math.max(maxX - minX, maxY - minY) / 255
  let sizeScore = 10
  if (size < 0.48) sizeScore = Math.max(2, 10 - ((0.48 - size) / 0.32) * 8)
  else if (size > 0.8) sizeScore = Math.max(4, 10 - ((size - 0.8) / 0.2) * 6)
  return Math.max(1, Math.min(20, Math.round(center + sizeScore)))
}

function neatnessFrom(options: {
  drawn: number
  expected: number | null
  rank: number | null
  maxRank: number
  targetScore: number | null
  bestScore: number | null
  strokes: Stroke[]
  visual: boolean
}): number {
  const expected = Math.max(1, options.expected ?? options.drawn)
  const target = Number(options.targetScore) || 0
  const best = Number(options.bestScore) || 0
  const perStroke = target / expected
  const relative = best > 0 ? Math.min(1, target / best) : options.visual ? 0.8 : 0.5
  const match = Math.max(0, Math.min(1, (perStroke - 0.45) / 0.48))
  const matchPoints = Math.round(match ** 1.15 * 20)
  const rank = Math.max(1, options.rank || 1)
  let rankPoints = 15
  if (rank === 2) rankPoints = 11
  else if (rank === 3) rankPoints = 8
  else if (rank >= 4) rankPoints = Math.max(2, 7 * (1 - (rank - 3) / Math.max(1, options.maxRank - 2)))
  const ranked = Math.round(rankPoints * (0.4 + 0.6 * relative))
  const countGap = options.expected == null ? 0 : Math.abs(options.drawn - options.expected)
  const countPoints = countGap === 0 ? 10 : countGap === 1 ? 5 : 1
  const passPoints = options.visual ? 5 : 15
  const total = matchPoints + ranked + smoothnessScore(options.strokes) + placementScore(options.strokes) + passPoints + countPoints
  return Math.max(20, Math.min(100, Math.round(total)))
}

export async function gradeCharacter(strokes: Stroke[], expected: string): Promise<CharGradeResult> {
  try {
    return await gradeCharacterInner(strokes, expected)
  } catch {
    return { passed: false, neatness: null, reason: 'grader_error' }
  }
}

async function gradeCharacterInner(strokes: Stroke[], expected: string): Promise<CharGradeResult> {
  if (!strokes.length) return { passed: false, neatness: null, reason: 'empty' }
  let matches: LookupMatch[] = []
  try {
    matches = await lookup(strokes, 40)
  } catch {
    matches = []
  }
  const expectedCount = strokeCountCache.has(expected) ? (strokeCountCache.get(expected) ?? null) : null
  if (!strokeCountCache.has(expected)) void expectedStrokeCount(expected)
  const judged = acceptMatch(matches, expected, strokes.length)
  if (judged.ok && strokeCountOk(strokes.length, expectedCount)) {
    return {
      passed: true,
      neatness: neatnessFrom({
        drawn: strokes.length,
        expected: expectedCount,
        rank: judged.rank,
        maxRank: rankRules(strokes.length).maxRank,
        targetScore: judged.targetScore,
        bestScore: judged.bestScore,
        strokes,
        visual: false,
      }),
      reason: null,
    }
  }

  if (expected === '一' && looksLikeYi(strokes)) {
    return {
      passed: true,
      neatness: neatnessFrom({
        drawn: strokes.length,
        expected: 1,
        rank: 1,
        maxRank: 1,
        targetScore: 0.88,
        bestScore: 1,
        strokes,
        visual: true,
      }),
      reason: null,
    }
  }

  const medians = await loadMedians(expected)
  if (medians && medians.length > 0) {
    const score = visualScore(normalizeStrokes(strokes), medians)
    const threshold = medians.length <= 5 ? 0.62 : 0.56
    if (score >= threshold && strokeCountOk(strokes.length, expectedCount)) {
      return {
        passed: true,
        neatness: neatnessFrom({
          drawn: strokes.length,
          expected: expectedCount,
          rank: 2,
          maxRank: 6,
          targetScore: score * Math.max(1, medians.length),
          bestScore: Math.max(1, medians.length),
          strokes,
          visual: true,
        }),
        reason: null,
      }
    }
  }

  return { passed: false, neatness: null, reason: judged.reason ?? 'unrecognized' }
}

export async function loadStrokeMedians(char: string): Promise<Stroke[] | null> {
  return loadMedians(char)
}
