import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { apiFetch } from './apiFetch'

const SAVED_MS = 2500
const TIMEOUT_MS = 10000

// Saves changes to the profile as they're made. `status` is null, or
// { result: 'saved' | 'failed', isNotes } for the latest one.
export function useProfileSaves({ userId, profile, setProfile }) {
  const [status, setStatus] = useState(null)
  // With changes that aren't rendered yet: each save sends the whole profile, so
  // quick changes in a row would otherwise undo each other.
  const latestRef = useRef(profile)
  const queueRef = useRef(Promise.resolve())
  const turnRef = useRef(0)

  useLayoutEffect(() => {
    latestRef.current = profile
  }, [profile])

  useEffect(() => {
    if (status?.result !== 'saved') return
    const timeout = setTimeout(() => setStatus(null), SAVED_MS)
    return () => clearTimeout(timeout)
  }, [status])

  function apply(change) {
    latestRef.current = { ...latestRef.current, ...change }
    setProfile(change)
  }

  // One at a time, so that an older save can't arrive last.
  function send(notes) {
    const turn = ++turnRef.current
    const isNotes = notes !== undefined
    setStatus(null)
    const sending = queueRef.current.then(async () => {
      const body = { ...latestRef.current, user_id: userId }
      if (isNotes) body.medical_notes = notes
      const isSaved = await apiFetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }).then((res) => res.ok, () => false)
      if (isSaved && isNotes) apply({ medical_notes: notes })
      if (turn === turnRef.current) setStatus({ result: isSaved ? 'saved' : 'failed', isNotes })
      return isSaved
    })
    queueRef.current = sending
    return sending
  }

  return {
    status,
    // Both return whether it worked. A change stays on screen either way, and
    // goes along with the next save.
    save: (change) => { apply(change); return send() },
    saveNotes: (notes) => send(notes),
    clearSaved: () => setStatus((current) => (current?.result === 'saved' ? null : current)),
  }
}
