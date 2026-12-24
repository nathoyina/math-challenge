import { isAlgorithmCorrect } from '../shared/algorithm.ts'
import { generateQuestions, type GeneratedQuestion } from '../shared/questions.ts'
import { scoreAnswer } from '../shared/scoring.ts'
import {
  questionSeconds,
  type AnswerPayload,
  type PlayerPublic,
  type QuestionPublic,
  type RevealPublic,
  type RoomPhase,
  type RoomSettings,
} from '../shared/types.ts'

export interface PracticeState {
  phase: RoomPhase
  settings: RoomSettings
  questions: GeneratedQuestion[]
  questionIndex: number
  question: QuestionPublic | null
  reveal: RevealPublic | null
  countdownEndsAt: number | null
  player: PlayerPublic
  locked: boolean
}

export function createPracticeState(settings: RoomSettings, name: string): PracticeState {
  return {
    phase: 'lobby',
    settings,
    questions: [],
    questionIndex: 0,
    question: null,
    reveal: null,
    countdownEndsAt: null,
    locked: false,
    player: {
      id: 'you',
      name,
      score: 0,
      connected: true,
      isHost: true,
      answered: false,
      lastCorrect: null,
      lastPoints: 0,
      lastTimeMs: null,
    },
  }
}

export function startPractice(state: PracticeState): PracticeState {
  const questions = generateQuestions(
    state.settings.operations,
    state.settings.difficulty,
    state.settings.questionCount,
  )
  return {
    ...state,
    questions,
    questionIndex: 0,
    phase: 'countdown',
    countdownEndsAt: Date.now() + 3000,
    question: null,
    reveal: null,
    locked: false,
    player: { ...state.player, score: 0, answered: false, lastCorrect: null, lastPoints: 0, lastTimeMs: null },
  }
}

export function beginPracticeQuestion(state: PracticeState, now = Date.now()): PracticeState {
  const generated = state.questions[state.questionIndex]
  if (!generated) return state
  const durationMs = questionSeconds(generated.layout) * 1000
  return {
    ...state,
    phase: 'question',
    countdownEndsAt: null,
    locked: false,
    reveal: null,
    question: {
      index: state.questionIndex,
      total: state.questions.length,
      prompt: generated.prompt,
      operation: generated.operation,
      layout: generated.layout,
      left: generated.left,
      right: generated.right,
      endsAt: now + durationMs,
      durationMs,
    },
    player: {
      ...state.player,
      answered: false,
      lastCorrect: null,
      lastPoints: 0,
      lastTimeMs: null,
    },
  }
}

export function submitPracticeAnswer(
  state: PracticeState,
  submission: AnswerPayload,
  now = Date.now(),
): PracticeState {
  if (state.phase !== 'question' || state.locked || !state.question) return state
  const generated = state.questions[state.questionIndex]
  if (!generated) return state
  const elapsed = Math.min(now - (state.question.endsAt - state.question.durationMs), state.question.durationMs)
  const correct =
    generated.layout === 'algorithm'
      ? isAlgorithmCorrect(generated.operation, generated.left, generated.right, {
          answer: submission.answer,
          marks: submission.marks ?? [],
          digits: submission.digits ?? [],
        })
      : submission.answer === generated.answer
  const points = scoreAnswer(correct, elapsed, state.question.durationMs)
  return revealPractice({
    ...state,
    locked: true,
    player: {
      ...state.player,
      score: state.player.score + points,
      answered: true,
      lastCorrect: correct,
      lastPoints: points,
      lastTimeMs: elapsed,
    },
  })
}

export function timeoutPractice(state: PracticeState): PracticeState {
  if (state.phase !== 'question' || !state.question) return state
  if (state.player.answered) return revealPractice(state)
  return revealPractice({
    ...state,
    locked: true,
    player: {
      ...state.player,
      answered: true,
      lastCorrect: false,
      lastPoints: 0,
      lastTimeMs: state.question.durationMs,
    },
  })
}

export function advancePractice(state: PracticeState): PracticeState {
  if (state.questionIndex + 1 >= state.questions.length) {
    return { ...state, phase: 'finished', question: null, reveal: null }
  }
  return beginPracticeQuestion({ ...state, questionIndex: state.questionIndex + 1 })
}

function revealPractice(state: PracticeState): PracticeState {
  const generated = state.questions[state.questionIndex]
  return {
    ...state,
    phase: 'reveal',
    reveal: generated
      ? {
          answer: generated.answer,
          prompt: generated.prompt,
          layout: generated.layout,
          left: generated.left,
          right: generated.right,
          operation: generated.operation,
        }
      : null,
  }
}
