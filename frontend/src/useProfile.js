import { useEffect, useState } from 'react'
import { apiFetch, isSavedCopy } from './apiFetch'
import { onServerReachable } from './serverStatus'

// The user's whole profile, or null while it loads or if it couldn't be loaded.
// Saving always sends all of it, so an older saved copy must not be edited: that
// would undo newer changes made on another device. It's replaced as soon as the
// server is back. `onLoad` gets every profile that's loaded.
export function useProfile(user, onLoad) {
  const [loaded, setLoaded] = useState({ userId: null, profile: null, isSavedCopy: false })

  useEffect(() => {
    if (!user) return
    let ignore = false
    let stopWaiting = null
    async function load(isReload) {
      let isSaved = false
      const data = await apiFetch(`/api/profile?user_id=${user.id}`)
        .then((res) => {
          isSaved = isSavedCopy(res)
          return res.ok ? res.json() : null
        })
        .catch(() => null)
      if (ignore) return
      if (isSaved || !data) stopWaiting = onServerReachable(() => load(true))
      if (isReload && !data) return
      const profile = data && { ...data, goals: data.goals || [] }
      setLoaded({ userId: user.id, profile, isSavedCopy: isSaved })
      if (profile) onLoad(profile)
    }
    load(false)
    return () => {
      ignore = true
      stopWaiting?.()
    }
    // Only a user switch should load the profile again, not a new callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const isLoading = loaded.userId !== user?.id
  return {
    profile: isLoading ? null : loaded.profile,
    isLoading,
    isLocked: loaded.isSavedCopy || (!isLoading && !loaded.profile),
    setProfile: (change) => setLoaded((current) => ({
      ...current,
      profile: { ...current.profile, ...change },
    })),
  }
}
