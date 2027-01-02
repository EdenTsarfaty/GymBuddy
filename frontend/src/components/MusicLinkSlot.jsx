import { useState } from 'react'
import { apiFetch } from '../apiFetch'
import CheckIcon from './icons/CheckIcon'
import PlusIcon from './icons/PlusIcon'
import XIcon from './icons/XIcon'

// One cell of the 3x2 grid — three states: empty (+ button), editing (paste
// input), filled (artwork + title). "spotify" is hardcoded as the provider
// sent to the resolve endpoint since it's the only one that exists, but
// nothing about this component's own shape assumes Spotify specifically —
// swapping in a provider picker later wouldn't change this file's structure.
// With `onCancelAdd` (desktop's shelf) an empty one starts in the editing state.
function MusicLinkSlot({ slotIndex, slot, userId, removeMode, isOffline, onSaved, onCleared, onCancelAdd }) {
  const [editing, setEditing] = useState(!!onCancelAdd)
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  function startEditing() {
    setDraft('')
    setError('')
    setEditing(true)
  }

  function cancelEditing() {
    setEditing(false)
    setError('')
    onCancelAdd?.()
  }

  async function handleSubmit() {
    const url = draft.trim()
    if (!url || loading) return
    setLoading(true)
    setError('')
    try {
      const res = await apiFetch(`/api/music-links/${slotIndex}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, provider: 'spotify', url }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || 'Something went wrong.')
        return
      }
      onSaved(data)
      setEditing(false)
    } catch {
      setError('Could not reach the server.')
    } finally {
      setLoading(false)
    }
  }

  async function handleClear() {
    try {
      await apiFetch(`/api/music-links/${slotIndex}?user_id=${userId}`, { method: 'DELETE' })
    } catch {
      // Best-effort — if this fails the slot just reappears on next load.
    }
    onCleared(slotIndex)
  }

  if (slot) {
    return (
      <div className="music-link-cell is-filled">
        <div className="music-link-artwork-wrap">
          <a
            href={slot.url}
            target="_blank"
            rel="noopener noreferrer"
            className="music-link-artwork-link"
            aria-label={slot.title ? `Open ${slot.title}` : 'Open link'}
            onClick={(e) => { if (removeMode) e.preventDefault() }}
          >
            {slot.thumbnail_url ? (
              <img src={slot.thumbnail_url} alt="" className="music-link-artwork" />
            ) : (
              <div className="music-link-artwork music-link-artwork-placeholder" />
            )}
          </a>
          {/* Desktop: revealed on hover only (see the hover:hover media
              query in CSS — a touch device never matches it). */}
          <button
            type="button"
            className="music-link-remove-btn"
            onClick={handleClear}
            disabled={isOffline}
            aria-label="Remove"
          >
            <XIcon size={12} />
          </button>
          {/* Mobile: no hover to reveal the small one, so a long-press on
              the header icon (see toggleMusicPanel in App.jsx) puts the
              whole panel into this bigger, always-visible, easier-to-hit
              version instead. */}
          {removeMode && (
            <button
              type="button"
              className="music-link-remove-btn-big"
              onClick={handleClear}
              disabled={isOffline}
              aria-label="Remove"
            >
              <XIcon size={20} />
            </button>
          )}
        </div>
        <span className="music-link-title">{slot.title || 'Untitled'}</span>
      </div>
    )
  }

  if (editing) {
    return (
      <div className="music-link-cell is-editing">
        <span className="music-link-input-label">Paste a Spotify link</span>
        <input
          type="text"
          className="music-link-input"
          value={draft}
          disabled={loading}
          autoFocus
          onChange={(e) => { setDraft(e.target.value); setError('') }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSubmit()
            if (e.key === 'Escape') cancelEditing()
          }}
        />
        <div className="music-link-input-actions">
          <button
            type="button"
            className="music-link-input-btn"
            onClick={handleSubmit}
            disabled={loading || !draft.trim() || isOffline}
            aria-label="Save link"
          >
            <CheckIcon size={13} />
          </button>
          <button
            type="button"
            className="music-link-input-btn"
            onClick={cancelEditing}
            disabled={loading}
            aria-label="Cancel"
          >
            <XIcon size={13} />
          </button>
        </div>
        {error && <span className="music-link-error">{error}</span>}
      </div>
    )
  }

  // Mirrors a filled cell's structure — an artwork-sized box plus a
  // title-sized spacer — so an empty cell takes roughly the same footprint
  // as a filled one instead of just a small floating circle.
  return (
    <div className="music-link-cell-empty">
      <div className="music-link-artwork-slot">
        <button type="button" className="music-provider-add-btn" onClick={startEditing} disabled={isOffline} aria-label="Add link">
          <PlusIcon size={18} />
        </button>
      </div>
      <span className="music-link-title music-link-title-spacer" aria-hidden="true">{' '}</span>
    </div>
  )
}

export default MusicLinkSlot
