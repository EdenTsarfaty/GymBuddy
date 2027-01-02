import { useState } from 'react'
import { MUSIC_SLOT_COUNT, useMusicLinks } from '../useMusicLinks'
import PlusIcon from './icons/PlusIcon'
import MusicLinkSlot from './MusicLinkSlot'

// Desktop's music links, on the page itself: every saved one, and "Add" for
// the next.
function MusicShelf({ userId, providerLabel, icon, isOffline }) {
  const { slots, saveSlot, clearSlot } = useMusicLinks(userId)
  const [adding, setAdding] = useState(false)
  const indices = Array.from({ length: MUSIC_SLOT_COUNT }, (_, index) => index)
  const filled = indices.filter((index) => slots[index])
  const firstEmpty = indices.find((index) => !slots[index])
  const canAdd = firstEmpty !== undefined && !isOffline
  const isAdding = adding && canAdd
  if (filled.length === 0 && !canAdd) return null

  return (
    <section className="music-shelf">
      <div className="music-shelf-head">
        <h3>{icon}{providerLabel}</h3>
        {canAdd && !isAdding && (
          <button type="button" onClick={() => setAdding(true)}>
            <PlusIcon size={13} />
            Add
          </button>
        )}
      </div>
      {filled.length === 0 && !isAdding && <p>Add a playlist, album or podcast to open it from here.</p>}
      <div className="music-shelf-grid">
        {filled.map((index) => (
          <MusicLinkSlot
            key={index}
            slotIndex={index}
            slot={slots[index]}
            userId={userId}
            isOffline={isOffline}
            onSaved={saveSlot}
            onCleared={clearSlot}
          />
        ))}
        {isAdding && (
          <MusicLinkSlot
            key={firstEmpty}
            slotIndex={firstEmpty}
            slot={null}
            userId={userId}
            isOffline={isOffline}
            onSaved={(link) => { saveSlot(link); setAdding(false) }}
            onCancelAdd={() => setAdding(false)}
          />
        )}
      </div>
    </section>
  )
}

export default MusicShelf
