import type { Difficulty, Operation } from './types.ts'
import { OPERATION_SYMBOLS } from './types.ts'

export type QuestionLayout = 'inline' | 'algorithm'

export interface GeneratedQuestion {
  prompt: string
  answer: number
  operation: Operation
  layout: QuestionLayout
  left: number
  right: number
}

function rand(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

function pick<T>(items: T[]): T {
  return items[rand(0, items.length - 1)]!
}

function usesAlgorithm(left: number, right: number): boolean {
  return Math.max(left, right) > 20
}

function needsCarry(a: number, b: number): boolean {
  let carry = 0
  while (a > 0 || b > 0 || carry > 0) {
    const sum = (a % 10) + (b % 10) + carry
    if (sum >= 10) return true
    carry = 0
    a = Math.floor(a / 10)
    b = Math.floor(b / 10)
    if (a === 0 && b === 0) break
  }
  return false
}

function needsBorrow(minuend: number, subtrahend: number): boolean {
  let top = minuend
  let bottom = subtrahend
  while (top > 0 || bottom > 0) {
    if (top % 10 < bottom % 10) return true
    top = Math.floor(top / 10)
    bottom = Math.floor(bottom / 10)
  }
  return false
}

function makeQuestion(
  left: number,
  right: number,
  operation: Operation,
  answer: number,
): GeneratedQuestion {
  return {
    prompt: `${left} ${OPERATION_SYMBOLS[operation]} ${right}`,
    answer,
    operation,
    layout: operation === 'add' || operation === 'sub' ? (usesAlgorithm(left, right) ? 'algorithm' : 'inline') : 'inline',
    left,
    right,
  }
}

function addition(difficulty: Difficulty): GeneratedQuestion {
  const ranges = {
    easy: [1, 20],
    medium: [21, 100],
    hard: [100, 1000],
  } as const
  const [min, max] = ranges[difficulty]
  const preferRegroup = difficulty !== 'easy'

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const a = rand(min, max)
    const b = rand(difficulty === 'easy' ? 1 : min, max)
    if (!preferRegroup || needsCarry(a, b) || attempt === 39) {
      return makeQuestion(a, b, 'add', a + b)
    }
  }

  return makeQuestion(min, min, 'add', min + min)
}

function subtraction(difficulty: Difficulty): GeneratedQuestion {
  const ranges = {
    easy: [2, 20],
    medium: [21, 100],
    hard: [100, 1000],
  } as const
  const [min, max] = ranges[difficulty]
  const preferRegroup = difficulty !== 'easy'

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const a = rand(min, max)
    const b = rand(1, a)
    if (!preferRegroup || needsBorrow(a, b) || attempt === 39) {
      return makeQuestion(a, b, 'sub', a - b)
    }
  }

  return makeQuestion(max, 1, 'sub', max - 1)
}

function multiplication(difficulty: Difficulty): GeneratedQuestion {
  const ranges = {
    easy: [1, 10],
    medium: [3, 12],
    hard: [6, 16],
  } as const
  const [min, max] = ranges[difficulty]
  const a = rand(min, max)
  const b = rand(min, max)
  return makeQuestion(a, b, 'mul', a * b)
}

function division(difficulty: Difficulty): GeneratedQuestion {
  const divisorRange = {
    easy: [1, 9],
    medium: [2, 9],
    hard: [2, 9],
  } as const
  const quotientRange = {
    easy: [1, 10],
    medium: [2, 12],
    hard: [4, 20],
  } as const
  const [divisorMin, divisorMax] = divisorRange[difficulty]
  const [quotientMin, quotientMax] = quotientRange[difficulty]
  const divisor = rand(divisorMin, divisorMax)
  const quotient = rand(quotientMin, quotientMax)
  const dividend = divisor * quotient
  return makeQuestion(dividend, divisor, 'div', quotient)
}

export function generateQuestion(
  operations: Operation[],
  difficulty: Difficulty,
): GeneratedQuestion {
  const pool = operations.length > 0 ? operations : (['add'] as Operation[])
  const operation = pick(pool)
  switch (operation) {
    case 'add':
      return addition(difficulty)
    case 'sub':
      return subtraction(difficulty)
    case 'mul':
      return multiplication(difficulty)
    case 'div':
      return division(difficulty)
  }
}

export function generateQuestions(
  operations: Operation[],
  difficulty: Difficulty,
  count: number,
): GeneratedQuestion[] {
  return Array.from({ length: count }, () => generateQuestion(operations, difficulty))
}
