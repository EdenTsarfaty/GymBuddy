import { useLayoutEffect, useState } from 'react'
import { MUSIC_SLOT_COUNT, useMusicLinks } from '../useMusicLinks'
import MusicLinkSlot from './MusicLinkSlot'

const COLUMNS = 2
const ROWS = MUSIC_SLOT_COUNT / COLUMNS

// Row 1 (2 cells) is always visible. Row 2 only appears once both of row
// 1's cells are filled, and row 3 only once row 2 is also fully filled —
// same "always exactly one step ahead, no gaps" idea as Edit Plan's day-
// reorder blueprint, just at row granularity instead of per-cell.
function visibleRowCount(slots) {
  let rows = 1
  for (let row = 0; row < ROWS - 1; row++) {
    const isRowFull = Array.from({ length: COLUMNS }, (_, col) => row * COLUMNS + col).every((i) => slots[i])
    if (!isRowFull) break
    rows = row + 2
  }
  return rows
}

// Sized to its own content, so it can't be positioned with a fixed CSS
// left/transform — a wide panel centered on an icon that sits near the
// screen's edge would spill off it (as it did before this). Instead it's
// measured and clamped in JS against `boundsRef` (the app's own column,
// not the full window — on desktop the app sits in a centered 480px strip
// with empty space either side, and the panel shouldn't wander into that).
// Starts hidden and re-measures whenever the content that determines its
// size changes (slot data loading in is the main one — the grid is a lot
// wider once real artwork/titles replace the plain "+" buttons).
function MusicProviderPanel({ userId, provider, panelRef, anchorRef, boundsRef, removeMode, isOffline }) {
  const providerLabel = provider ? provider.charAt(0).toUpperCase() + provider.slice(1) : 'Music Provider'
  const { slots, saveSlot, clearSlot } = useMusicLinks(userId)
  const [positionStyle, setPositionStyle] = useState({ visibility: 'hidden' })
  const [coneLeft, setConeLeft] = useState(0)

  useLayoutEffect(() => {
    if (!panelRef.current || !anchorRef.current || !boundsRef.current) return
    const MARGIN = 16
    const anchorRect = anchorRef.current.getBoundingClientRect()
    const panelRect = panelRef.current.getBoundingClientRect()
    const boundsRect = boundsRef.current.getBoundingClientRect()

    const minLeft = boundsRect.left + MARGIN
    const maxLeft = Math.max(minLeft, boundsRect.right - MARGIN - panelRect.width)
    const idealLeft = anchorRect.left + anchorRect.width / 2 - panelRect.width / 2
    const left = Math.min(Math.max(idealLeft, minLeft), maxLeft)

    setConeLeft(anchorRect.left + anchorRect.width / 2 - left)
    setPositionStyle({ position: 'fixed', top: anchorRect.bottom + 14, left, visibility: 'visible' })
  }, [slots, removeMode, anchorRef, boundsRef, panelRef])

  return (
    <div
      className="music-provider-panel"
      ref={panelRef}
      style={{ ...positionStyle, '--cone-left': `${coneLeft}px` }}
    >
      <div className="music-provider-grid">
        {Array.from({ length: visibleRowCount(slots) }).flatMap((_, row) => {
          const indices = Array.from({ length: COLUMNS }, (_, col) => row * COLUMNS + col)
          // Offline: a row of nothing but "+" buttons can't do anything (adding
          // hits the server), so it's just noise — skip it. A row with at
          // least one real link still shows, "+" disabled alongside it.
          if (isOffline && !indices.some((i) => slots[i])) return []
          return indices
        }).map((i) => (
          <MusicLinkSlot
            key={i}
            slotIndex={i}
            slot={slots[i] || null}
            userId={userId}
            removeMode={removeMode}
            isOffline={isOffline}
            onSaved={saveSlot}
            onCleared={clearSlot}
          />
        ))}
      </div>
      {!removeMode && (
        <p className="music-provider-tip">Tip: hold the {providerLabel} button to remove a link.</p>
      )}
    </div>
  )
}

export default MusicProviderPanel
