import { exerciseAmounts } from '../exerciseAmounts'
import { CATEGORY_META } from './icons/categoryMeta'
import DumbbellIcon from './icons/DumbbellIcon'
import PlayIcon from './icons/PlayIcon'

// Desktop's way into Play mode: the next exercise on a slanted banner.
function PlayStrip({ next, doneCount, totalCount, onPlay }) {
  const Icon = CATEGORY_META[next.category]?.Icon ?? DumbbellIcon
  return (
    <section className="strip">
      <div className="strip-block">
        <span className="strip-icon" aria-hidden="true"><Icon size={210} /></span>
        <div className="strip-text">
          <span>{doneCount > 0 ? 'Up next' : 'First up'}</span>
          <strong>{next.name}</strong>
          <span className="strip-amounts">
            {exerciseAmounts(next).map((text) => <b key={text}>{text}</b>)}
          </span>
        </div>
        <button type="button" className="strip-btn" onClick={onPlay}>
          <PlayIcon size={16} />
          {doneCount > 0 ? 'Continue' : 'Play'}
        </button>
      </div>
      <div className="strip-side">
        <strong>{doneCount}/{totalCount}</strong>
        <span>done</span>
      </div>
    </section>
  )
}

export default PlayStrip
