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
        <p>
          <strong>Host a game.</strong> Choose operations and difficulty, then create a room. Share
          the code with up to 4 friends, or start a practice sprint on your own.
        </p>
        <p>
          <strong>Join a game.</strong> Enter your name and the room code. The host starts the race
          when everyone is in.
        </p>
        <p>
          <strong>Beat the clock.</strong> Type with your computer or phone keyboard. Your first
          submit is final. The answer appears when everyone has answered or time runs out. Questions
          last 20 seconds. Addition and subtraction within 20 stay on one line. Larger problems up
          to 1000 use the column algorithm: show every rename, then the answer, with 30 seconds.
        </p>
        <p>
          <strong>Score points.</strong> A correct answer earns 200 to 1000 points based on time
          left. Wrong or missed answers earn zero. Highest total wins.
        </p>
        <button type="button" className="primary-btn" onClick={onClose}>
          Got it
        </button>
      </div>
    </div>
  )
}
