import type { Operation } from './types.ts'

export interface AlgorithmWorking {
  width: number
  leftDigits: Array<number | null>
  rightDigits: Array<number | null>
  marks: Array<number | null>
  answerDigits: Array<number | null>
}

export interface AlgorithmSubmission {
  answer: number
  marks: Array<number | null>
  digits: Array<number | null>
}

function digitList(value: number): number[] {
  return String(value).split('').map(Number)
}

function padDigits(value: number, width: number): Array<number | null> {
  const digits = digitList(value)
  const pad = width - digits.length
  return [...Array.from({ length: pad }, () => null), ...digits]
}

function numericPad(value: number, width: number): number[] {
  return String(value)
    .padStart(width, '0')
    .split('')
    .map(Number)
}

export function additionWorking(left: number, right: number): AlgorithmWorking {
  const answer = left + right
  const width = Math.max(digitList(left).length, digitList(right).length, digitList(answer).length)
  const leftNums = numericPad(left, width)
  const rightNums = numericPad(right, width)
  const marks: Array<number | null> = Array.from({ length: width }, () => null)
  let carry = 0

  for (let index = width - 1; index >= 0; index -= 1) {
    const sum = leftNums[index]! + rightNums[index]! + carry
    carry = Math.floor(sum / 10)
    if (carry > 0 && index > 0) {
      marks[index - 1] = carry
    }
  }

  return {
    width,
    leftDigits: padDigits(left, width),
    rightDigits: padDigits(right, width),
    marks,
    answerDigits: padDigits(answer, width),
  }
}

export function subtractionWorking(left: number, right: number): AlgorithmWorking {
  const width = Math.max(digitList(left).length, digitList(right).length)
  const original = numericPad(left, width)
  const bottom = numericPad(right, width)
  const working = [...original]

  for (let index = width - 1; index >= 0; index -= 1) {
    if (working[index]! >= bottom[index]!) continue
    let donor = index - 1
    while (donor >= 0 && working[donor] === 0) {
      working[donor] = 9
      donor -= 1
    }
    if (donor >= 0) working[donor] = working[donor]! - 1
    working[index] = working[index]! + 10
  }

  const marks = working.map((digit, index) => (digit === original[index] ? null : digit))
  const answer = left - right

  return {
    width,
    leftDigits: padDigits(left, width),
    rightDigits: padDigits(right, width),
    marks,
    answerDigits: padDigits(answer, width),
  }
}

export function getAlgorithmWorking(
  operation: Operation,
  left: number,
  right: number,
): AlgorithmWorking | null {
  if (operation === 'add') return additionWorking(left, right)
  if (operation === 'sub') return subtractionWorking(left, right)
  return null
}

function sameMark(expected: number | null, given: number | null | undefined): boolean {
  if (expected == null) return given == null
  return given === expected
}

export function isAlgorithmCorrect(
  operation: Operation,
  left: number,
  right: number,
  submission: AlgorithmSubmission,
): boolean {
  const working = getAlgorithmWorking(operation, left, right)
  if (!working) return false
  if (submission.answer !== (operation === 'add' ? left + right : left - right)) return false
  if (submission.marks.length !== working.width || submission.digits.length !== working.width) {
    return false
  }
  if (working.marks.some((mark, index) => !sameMark(mark, submission.marks[index]))) return false
  return working.answerDigits.every((digit, index) => submission.digits[index] === digit)
}

export function isAlgorithmComplete(
  operation: Operation,
  left: number,
  right: number,
  marks: Array<number | null>,
  digits: Array<number | null>,
): boolean {
  const working = getAlgorithmWorking(operation, left, right)
  if (!working) return false
  const digitsReady = working.answerDigits.every((digit, index) =>
    digit == null ? digits[index] == null : digits[index] != null,
  )
  return digitsReady && working.marks.every((mark, index) => mark == null || marks[index] != null)
}
