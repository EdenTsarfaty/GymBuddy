import { API_BASE } from './apiBase'

// Whether the server answers, as last seen by the health check in App.jsx.
// Kept outside of React so that requests can use it too.
let isReachable = true
const waitingForLost = new Set()
const waitingForBack = new Set()

const SLOW_MS = 2000
const OFFLINE_MS = 5000
const RETRY_MS = 1000

export function isServerReachable() {
  return isReachable
}

export function setServerReachable(value) {
  isReachable = value
  const waiting = value ? waitingForBack : waitingForLost
  const callbacks = [...waiting]
  waiting.clear()
  for (const callback of callbacks) callback()
}

// These run `callback` once, the next time the server turns out to be
// unreachable or reachable. Both return a function that stops waiting for it.
export function onServerUnreachable(callback) {
  waitingForLost.add(callback)
  return () => waitingForLost.delete(callback)
}

export function onServerReachable(callback) {
  waitingForBack.add(callback)
  return () => waitingForBack.delete(callback)
}

// Resolves to whether the server answers within OFFLINE_MS. `onSlow` runs when
// it hasn't answered after SLOW_MS, or as soon as a try fails.
//
// Without a connection, a request over Tailscale isn't refused but gets no
// answer at all. Lost packets are sent again within the same try, so a slow try
// is left running; the second one is for when its connection itself is dead.
export function checkServer({ signal, onSlow }) {
  return new Promise((resolve) => {
    const controller = new AbortController()
    const timeouts = []
    let isDone = false
    let isSlow = false

    function finish(isAnswering) {
      if (isDone) return
      isDone = true
      timeouts.forEach(clearTimeout)
      controller.abort()
      resolve(isAnswering)
    }

    function reportSlow() {
      if (isSlow || isDone) return
      isSlow = true
      onSlow()
    }

    async function attempt() {
      const isOk = await fetch(`${API_BASE}/api/health`, { signal: controller.signal, cache: 'no-store' })
        .then((res) => res.ok)
        .catch(() => false)
      if (isDone) return
      if (isOk) {
        finish(true)
        return
      }
      reportSlow()
      timeouts.push(setTimeout(attempt, RETRY_MS))
    }

    signal.addEventListener('abort', () => finish(false), { once: true })
    timeouts.push(setTimeout(() => { reportSlow(); attempt() }, SLOW_MS))
    timeouts.push(setTimeout(() => finish(false), OFFLINE_MS))
    attempt()
  })
}
