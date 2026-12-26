import { forwardRef, useEffect, useImperativeHandle, useRef, type PointerEvent } from 'react'
import type { Stroke, StrokePoint } from './recognize.ts'

export interface HanziPadHandle {
  getStrokes: () => Stroke[]
  undo: () => void
  clear: () => void
}

interface HanziPadProps {
  disabled?: boolean
  feedback?: 'pass' | 'fail' | null
  onFirstStroke?: () => void
  onChange?: (strokes: Stroke[]) => void
}

function drawGrid(ctx: CanvasRenderingContext2D, size: number) {
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--tx-box').trim() || '#151a21'
  ctx.fillRect(0, 0, size, size)
  ctx.strokeStyle = 'rgba(120, 150, 180, 0.35)'
  ctx.lineWidth = 1
  ctx.setLineDash([5, 5])
  ctx.beginPath()
  ctx.moveTo(size / 2, 8)
  ctx.lineTo(size / 2, size - 8)
  ctx.moveTo(8, size / 2)
  ctx.lineTo(size - 8, size / 2)
  ctx.moveTo(10, 10)
  ctx.lineTo(size - 10, size - 10)
  ctx.moveTo(size - 10, 10)
  ctx.lineTo(10, size - 10)
  ctx.stroke()
  ctx.setLineDash([])
}

function paint(ctx: CanvasRenderingContext2D, size: number, strokes: Stroke[], current: Stroke | null) {
  drawGrid(ctx, size)
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--tx-ink').trim() || '#f4f7fb'
  ctx.fillStyle = ctx.strokeStyle
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(4, size * 0.035)
  const scale = size / 255
  const draw = (stroke: Stroke) => {
    if (stroke.length === 0) return
    if (stroke.length === 1) {
      ctx.beginPath()
      ctx.arc(stroke[0][0] * scale, stroke[0][1] * scale, ctx.lineWidth / 2, 0, Math.PI * 2)
      ctx.fill()
      return
    }
    ctx.beginPath()
    ctx.moveTo(stroke[0][0] * scale, stroke[0][1] * scale)
    for (let i = 1; i < stroke.length; i += 1) {
      ctx.lineTo(stroke[i][0] * scale, stroke[i][1] * scale)
    }
    ctx.stroke()
  }
  for (const stroke of strokes) draw(stroke)
  if (current) draw(current)
}

export const HanziPad = forwardRef<HanziPadHandle, HanziPadProps>(function HanziPad(
  { disabled = false, feedback = null, onFirstStroke, onChange },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const strokesRef = useRef<Stroke[]>([])
  const currentRef = useRef<Stroke | null>(null)
  const startedRef = useRef(false)

  const redraw = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    paint(ctx, canvas.width, strokesRef.current, currentRef.current)
  }

  useImperativeHandle(ref, () => ({
    getStrokes: () => {
      const strokes = strokesRef.current.map((stroke) => stroke.map((point) => [...point] as StrokePoint))
      if (currentRef.current?.length) {
        strokes.push(currentRef.current.map((point) => [...point] as StrokePoint))
      }
      return strokes
    },
    undo: () => {
      strokesRef.current = strokesRef.current.slice(0, -1)
      onChange?.(strokesRef.current)
      redraw()
    },
    clear: () => {
      strokesRef.current = []
      currentRef.current = null
      onChange?.(strokesRef.current)
      redraw()
    },
  }))

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const size = Math.max(120, Math.round(rect.width))
      if (canvas.width !== size) {
        canvas.width = size
        canvas.height = size
      }
      redraw()
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    redraw()
  }, [feedback])

  const pointFromEvent = (event: PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = canvasRef.current
    if (!canvas) return [0, 0]
    const rect = canvas.getBoundingClientRect()
    return [
      ((event.clientX - rect.left) / rect.width) * 255,
      ((event.clientY - rect.top) / rect.height) * 255,
    ]
  }

  return (
    <canvas
      ref={canvasRef}
      className={`tx-pad ${feedback === 'pass' ? 'is-pass' : ''} ${feedback === 'fail' ? 'is-fail' : ''}`}
      aria-label="Writing box"
      onPointerDown={(event) => {
        if (disabled) return
        event.currentTarget.setPointerCapture(event.pointerId)
        if (!startedRef.current) {
          startedRef.current = true
          onFirstStroke?.()
        }
        currentRef.current = [pointFromEvent(event)]
        redraw()
      }}
      onPointerMove={(event) => {
        if (disabled || !currentRef.current) return
        currentRef.current.push(pointFromEvent(event))
        redraw()
      }}
      onPointerUp={() => {
        if (disabled || !currentRef.current) return
        strokesRef.current = [...strokesRef.current, currentRef.current]
        currentRef.current = null
        onChange?.(strokesRef.current)
        redraw()
      }}
      onPointerCancel={() => {
        currentRef.current = null
        redraw()
      }}
    />
  )
})
