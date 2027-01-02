import { useWaveEdge } from '../useWaveEdge'
import CompleteIcon from './icons/CompleteIcon'
import PauseIcon from './icons/PauseIcon'
import PlayIcon from './icons/PlayIcon'
import UncompleteIcon from './icons/UncompleteIcon'

const PLAY_LABEL = { idle: 'Play', running: 'Pause', paused: 'Resume' }

// Desktop's cardio card. While the timer runs, the coloured block shows the
// progress: its slanted edge travels from the left and reaches the banner's
// normal shape at the planned time. `progress` (0 to 1) is null without one,
// and the block then stays full.
function CardioStrip({ name, Icon, plannedMinutes, status, time, progress, completed, sessionText, onPlay, onComplete }) {
  const isTiming = !completed && status !== 'idle'
  const fillRef = useWaveEdge(isTiming && progress != null ? progress : 1, !completed && status === 'running')
  const minutesLeft = isTiming && progress != null ? Math.ceil(plannedMinutes * (1 - progress)) : null

  const content = (
    <>
      <span className="strip-icon" aria-hidden="true"><Icon size={190} /></span>
      <div className="strip-text">
        {isTiming ? (
          <>
            <span>{status === 'paused' ? `${name}, paused` : name}</span>
            <strong className="strip-time">{time}</strong>
          </>
        ) : (
          <>
            <strong>{name}</strong>
            {completed && <span>{sessionText ? `Done in ${sessionText}` : 'Done'}</span>}
          </>
        )}
      </div>
    </>
  )

  return (
    <section className={`strip is-cardio ${isTiming ? 'is-timing' : ''}`}>
      <div className="strip-track">
        <div className="strip-layer">{content}</div>
        {/* The same again in the block's colours, so they flip as its edge passes. */}
        <div className="strip-layer is-fill" aria-hidden="true" ref={fillRef}>{content}</div>
        <div className="strip-buttons">
          {!completed && (
            <button type="button" className="strip-btn" onClick={onPlay}>
              {status === 'running' ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
              {PLAY_LABEL[status]}
            </button>
          )}
          <button
            type="button"
            className={`strip-btn ${completed ? '' : 'is-second'}`}
            aria-pressed={completed}
            onClick={onComplete}
          >
            {completed ? <UncompleteIcon size={18} /> : <CompleteIcon size={18} />}
            {completed ? 'Uncomplete' : 'Complete'}
          </button>
        </div>
      </div>
      <div className="strip-side">
        {completed ? <CompleteIcon size={44} /> : plannedMinutes && (
          <>
            <strong>{minutesLeft ?? plannedMinutes}</strong>
            <span>{minutesLeft != null ? 'min left' : 'min'}</span>
          </>
        )}
      </div>
    </section>
  )
}

export default CardioStrip
