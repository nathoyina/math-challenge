import { formatSeconds } from '../../shared/scoring.ts'
import type { PlayerPublic, RoomPhase } from '../../shared/types.ts'

const AVATARS = ['🦊', '🐰', '🐼', '🐸', '🐯']

interface PlayerListProps {
  players: PlayerPublic[]
  phase: RoomPhase
  selfId?: string
}

export function PlayerList({ players, phase, selfId }: PlayerListProps) {
  const ranked =
    phase === 'lobby'
      ? players
      : [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))

  return (
    <ul className="player-list">
      {ranked.map((player, index) => (
        <li
          key={player.id}
          className={[
            player.id === selfId ? 'self' : '',
            player.connected ? '' : 'offline',
            player.answered && phase === 'question' ? 'answered' : '',
            player.lastCorrect === true ? 'correct' : '',
            player.lastCorrect === false ? 'wrong' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <span className="rank">{phase === 'lobby' ? '' : index + 1}</span>
          <span className="avatar" aria-hidden="true">
            {AVATARS[index % AVATARS.length]}
          </span>
          <span className="player-name">
            {player.name}
            {player.id === selfId ? <em> You</em> : null}
          </span>
          <span className="player-meta">
            {phase === 'question' && player.answered ? 'Locked in' : null}
            {phase === 'question' && !player.answered && player.connected ? 'Thinking' : null}
            {phase === 'question' && !player.answered && !player.connected ? 'Away' : null}
            {(phase === 'reveal' || phase === 'finished') && player.lastTimeMs != null
              ? `${player.lastCorrect ? '+' : ''}${player.lastPoints} · ${formatSeconds(player.lastTimeMs)}s`
              : null}
            {phase === 'lobby' ? (player.isHost ? 'Host' : player.connected ? 'Ready' : 'Away') : null}
          </span>
          {phase === 'lobby' ? null : <strong>{player.score}</strong>}
        </li>
      ))}
    </ul>
  )
}
