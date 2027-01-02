import { useState } from 'react'
import { formatDuration } from '../formatDuration'
import CheckIcon from './icons/CheckIcon'
import ChevronDownIcon from './icons/ChevronDownIcon'
import CompleteIcon from './icons/CompleteIcon'
import OfflineIcon from './icons/OfflineIcon'
import StopwatchIcon from './icons/StopwatchIcon'

// Enough to see what's coming without pushing "Saved for later" off the screen.
const PREVIEW_COUNT = 4

function amounts({ sets, reps, weight, duration }) {
  const perSet = duration != null ? formatDuration(duration) : reps > 0 ? reps : null
  return [
    sets > 0 && perSet != null ? `${sets} × ${perSet}` : perSet,
    duration == null && weight != null ? `${Math.round(weight)} kg` : null,
  ].filter((text) => text != null)
}

// The first `previewCount` rows, and a button for the rest.
function PlayGroup({ title, kind, items, previewCount = items.length, moreLabel, lessLabel, onPick }) {
  const [isOpen, setIsOpen] = useState(false)
  if (items.length === 0) return null
  const hasMore = items.length > previewCount

  return (
    <section className={`play-group is-${kind}`}>
      {title && <h3>{title}</h3>}
      {(isOpen ? items : items.slice(0, previewCount)).map((item) => (
        <button key={item.id} type="button" className="play-item" onClick={() => onPick(item.id)}>
          {kind === 'done' && <CheckIcon size={16} />}
          <span className="play-item-name">{item.name}</span>
          {amounts(item).map((text) => <span key={text} className="play-item-amount">{text}</span>)}
        </button>
      ))}
      {hasMore && (
        <button type="button" className="play-more" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
          {isOpen ? lessLabel : moreLabel}
          <ChevronDownIcon size={14} />
        </button>
      )}
    </section>
  )
}

// One exercise at a time: the homescreen's own card, opened, above what's left.
// `laterIds` are the exercises put off with "Do later", in that order.
// `renderCard` gets the exercise and a token that makes its card swipe itself
// complete once it isn't 0.
function PlayView({ isOffline, items, completedIds, laterIds, current, onPick, onLater, onOpenTimer, renderCard }) {
  const [swipingId, setSwipingId] = useState(null)
  // Cleared once it's done, or undoing the exercise would complete it again.
  if (swipingId != null && (completedIds.has(swipingId) || swipingId !== current?.id)) setSwipingId(null)
  if (!current) return null

  const isDone = (item) => completedIds.has(item.id)
  const others = items.filter((item) => item.id !== current.id)
  const done = others.filter(isDone)
  const later = laterIds.map((id) => others.find((item) => item.id === id)).filter((item) => item && !isDone(item))
  const next = others.filter((item) => !isDone(item) && !laterIds.includes(item.id))

  function pillClass(item) {
    if (isDone(item)) return item.id === current.id ? 'is-done is-current' : 'is-done'
    if (item.id === current.id) return 'is-current'
    return later.includes(item) ? 'is-later' : ''
  }

  return (
    <main className="play-view">
      <div className="play-progress">
        <div className="play-progress-line">
          <span>{items.filter(isDone).length} of {items.length} done</span>
          {isOffline && <span className="play-offline"><OfflineIcon size={20} />Offline mode</span>}
        </div>
        <div className="play-bar" aria-hidden="true">
          {items.map((item) => <i key={item.id} className={pillClass(item)} />)}
        </div>
      </div>

      <div className="play-now">
        <div className="play-card" key={current.id}>
          {renderCard(current, swipingId === current.id ? 1 : 0)}
        </div>
        {!isDone(current) && (
          <div className="play-actions">
            {next.length + later.length > 0 && (
              <button type="button" className="play-btn" onClick={() => onLater(current.id)}>Do later</button>
            )}
            {current.duration != null && (
              <button type="button" className="play-btn" onClick={() => onOpenTimer(current)}>
                <StopwatchIcon size={18} />
                Timer
              </button>
            )}
            <button type="button" className="play-btn is-main" onClick={() => setSwipingId(current.id)}>
              <CompleteIcon size={22} />
              Done
            </button>
          </div>
        )}
      </div>

      <div className="play-rest">
        <PlayGroup
          title="What's left"
          kind="next"
          items={next}
          // Hiding a single row wouldn't save any space.
          previewCount={next.length > PREVIEW_COUNT + 1 ? PREVIEW_COUNT : next.length}
          moreLabel={`Show ${next.length - PREVIEW_COUNT} more`}
          lessLabel="Show fewer"
          onPick={onPick}
        />
        <PlayGroup title="Saved for later" kind="later" items={later} onPick={onPick} />
        <PlayGroup
          kind="done"
          items={done}
          previewCount={0}
          moreLabel={`Show ${done.length} done`}
          lessLabel={`Hide ${done.length} done`}
          onPick={onPick}
        />
      </div>
    </main>
  )
}

export default PlayView
