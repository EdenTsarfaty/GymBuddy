import { API_BASE } from './apiBase'
import { getLogin, reportLoginNeeded } from './login'
import { isServerReachable, onServerUnreachable } from './serverStatus'

const savedCopies = new WeakSet()

// Whether a response is an older answer, used because the server can't be reached.
export function isSavedCopy(res) {
  return savedCopies.has(res)
}

// The service worker saves every answer it gets (see vite.config.js). It also
// falls back to them itself, but only after waiting for each request.
async function getSavedCopy(path) {
  if (!('caches' in window)) return null
  try {
    const cache = await caches.open('api-cache')
    const res = await cache.match(`${API_BASE}${path}`, { ignoreVary: true })
    if (res) savedCopies.add(res)
    return res ?? null
  } catch {
    return null
  }
}

async function send(path, options) {
  const token = getLogin()?.token
  const res = await fetch(`${API_BASE}${path}`, token
    ? { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } }
    : options)
  // A wrong Streak Guardian password is a 401 too, so the code decides. The
  // token may also have been replaced while an old request was on its way.
  if (res.status === 401 && getLogin()?.token === token) {
    const body = await res.clone().json().catch(() => null)
    if (body?.code === 'login_needed') reportLoginNeeded()
  }
  return res
}

// fetch() for the server's own addresses, sent as the logged-in user. Once the
// server is known to be unreachable, anything that only reads gets its saved
// copy right away, including requests that are still waiting for an answer.
export async function apiFetch(path, options = {}) {
  if (options.method && options.method !== 'GET') return send(path, options)

  if (!isServerReachable()) {
    const saved = await getSavedCopy(path)
    if (saved) return saved
  }

  // Cancels the request once its saved copy is used. Left waiting, a few of them
  // would take up all connections the browser allows, even for the health check.
  const controller = new AbortController()
  options.signal?.addEventListener('abort', () => controller.abort(), { once: true })
  if (options.signal?.aborted) controller.abort()

  let isAnswered = false
  let stopWaiting
  const savedOnceUnreachable = new Promise((resolve) => {
    stopWaiting = onServerUnreachable(async () => {
      const saved = await getSavedCopy(path)
      if (!saved || isAnswered) return
      resolve(saved)
      controller.abort()
    })
  })
  try {
    return await Promise.race([send(path, { ...options, signal: controller.signal }), savedOnceUnreachable])
  } finally {
    isAnswered = true
    stopWaiting()
  }
}
