interface HowToPlayProps {
  onClose: () => void
}

export function HowToPlay({ onClose }: HowToPlayProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-labelledby="how-to-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <h2 id="how-to-title">How to play</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close how to play">
            ×
          </button>
        </div>
        <ol className="how-to-steps">
          <li>Enter your name. Host a room, or practice solo.</li>
          <li>Friends join with the 4-letter code.</li>
          <li>Answer before time runs out. First submit counts.</li>
          <li>Faster correct answers score more. Highest score wins.</li>
        </ol>
        <button type="button" className="primary-btn" onClick={onClose}>
          Got it
        </button>
      </div>
    </div>
  )
}
