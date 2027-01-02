import { useEffect, useState } from 'react'
import { apiFetch } from './apiFetch'

export const MUSIC_SLOT_COUNT = 6

// The user's saved music links by slot index.
export function useMusicLinks(userId) {
  const [slots, setSlots] = useState({})

  useEffect(() => {
    if (!userId) return
    apiFetch(`/api/music-links?user_id=${userId}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        const map = {}
        for (const row of rows) map[row.slot_index] = row
        setSlots(map)

        // The stored title/thumbnail is a snapshot from whenever the link
        // was added — fine for a track/album, but a podcast show's oEmbed
        // reflects its *latest episode*, so that snapshot goes stale the
        // moment a new one airs. Refresh live, straight from Spotify's own
        // oEmbed (confirmed to allow cross-origin browser fetches) rather
        // than trusting the backend's copy — falls back to the stored
        // snapshot per-slot if the live fetch fails, so a Spotify hiccup
        // just means "not updated this time," never a blank slot.
        for (const row of rows) {
          if (row.provider !== 'spotify') continue
          fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(row.url)}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((oembed) => {
              if (!oembed) return
              setSlots((current) => {
                // The slot may have been cleared while this was in flight —
                // nothing to refresh onto in that case.
                if (!current[row.slot_index]) return current
                return {
                  ...current,
                  [row.slot_index]: { ...current[row.slot_index], title: oembed.title, thumbnail_url: oembed.thumbnail_url },
                }
              })

              // Syncs the DB's stored snapshot toward what we just found —
              // best-effort, not blocking on it — so the *next* time this
              // (or any other device's) panel loads, GET /api/music-links
              // already serves this instead of whatever was frozen at
              // add-time. Only bothers if it actually changed.
              if (oembed.title !== row.title || oembed.thumbnail_url !== row.thumbnail_url) {
                apiFetch(`/api/music-links/${row.slot_index}/metadata`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ user_id: userId, title: oembed.title, thumbnail_url: oembed.thumbnail_url }),
                }).catch(() => {})
              }
            })
            .catch(() => {})
        }
      })
      .catch(() => {})
  }, [userId])

  function saveSlot(link) {
    setSlots((current) => ({ ...current, [link.slot_index]: link }))
  }

  function clearSlot(index) {
    setSlots((current) => {
      const next = { ...current }
      delete next[index]
      return next
    })
  }

  return { slots, saveSlot, clearSlot }
}
