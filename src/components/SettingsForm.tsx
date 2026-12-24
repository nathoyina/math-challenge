import {
  OPERATION_SYMBOLS,
  OPERATIONS,
  type Difficulty,
  type Operation,
  type RoomSettings,
} from '../../shared/types.ts'

interface SettingsFormProps {
  settings: RoomSettings
  disabled?: boolean
  onChange: (settings: RoomSettings) => void
}

const DIFFICULTIES: { id: Difficulty; label: string }[] = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
]

const OPERATION_NAMES: Record<Operation, string> = {
  add: 'Add',
  sub: 'Subtract',
  mul: 'Multiply',
  div: 'Divide',
}

export function SettingsForm({ settings, disabled, onChange }: SettingsFormProps) {
  function toggleOperation(operation: Operation) {
    const has = settings.operations.includes(operation)
    const next = has
      ? settings.operations.filter((item) => item !== operation)
      : [...settings.operations, operation]
    onChange({ ...settings, operations: next.length > 0 ? next : [operation] })
  }

  return (
    <div className="settings-form">
      <fieldset disabled={disabled}>
        <legend>Operations</legend>
        <div className="op-row">
          {OPERATIONS.map((operation) => (
            <button
              key={operation}
              type="button"
              className={`op-btn ${operation} ${settings.operations.includes(operation) ? 'on' : ''}`}
              onClick={() => toggleOperation(operation)}
              aria-pressed={settings.operations.includes(operation)}
            >
              <span>{OPERATION_SYMBOLS[operation]}</span>
              {OPERATION_NAMES[operation]}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset disabled={disabled}>
        <legend>Difficulty</legend>
        <div className="diff-row">
          {DIFFICULTIES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={settings.difficulty === item.id ? 'diff-btn on' : 'diff-btn'}
              onClick={() => onChange({ ...settings, difficulty: item.id })}
            >
              {item.label}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="field">
        Questions
        <select
          disabled={disabled}
          value={settings.questionCount}
          onChange={(event) =>
            onChange({ ...settings, questionCount: Number(event.target.value) })
          }
        >
          {[8, 10, 12, 15].map((count) => (
            <option key={count} value={count}>
              {count}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
