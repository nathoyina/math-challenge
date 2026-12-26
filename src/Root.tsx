import { useState } from 'react'
import MathApp from './App.tsx'
import { DictationApp } from './dictation/DictationApp.tsx'

function initialGame(): 'pick' | 'math' | 'dictation' {
  const params = new URLSearchParams(window.location.search)
  if (params.has('dictation') || params.has('room')) return 'dictation'
  return 'pick'
}

export default function Root() {
  const [game, setGame] = useState(initialGame)
  const room = new URLSearchParams(window.location.search).get('room') ?? ''

  if (game === 'math') return <MathApp />
  if (game === 'dictation') {
    return <DictationApp initialRoom={room} onExit={() => setGame('pick')} />
  }

  return (
    <div className="tx-picker">
      <div className="tx-picker-card">
        <h1>Pick a game</h1>
        <p>Math Rush is the speed-round race. 听写 is the handwritten Chinese dictation game.</p>
        <button type="button" onClick={() => setGame('math')}>Math Rush</button>
        <button type="button" className="alt" onClick={() => setGame('dictation')}>听写 · Chinese writing</button>
      </div>
    </div>
  )
}
