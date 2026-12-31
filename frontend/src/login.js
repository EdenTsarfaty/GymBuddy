const LOGIN_STORAGE_KEY = 'gymbuddy-login'
export const CURRENT_USER_STORAGE_KEY = 'gymbuddy-current-user-id'

// For development and demos: opens the app without a login, as any local user.
// The server must not have REQUIRE_LOGIN on.
export const SKIP_LOGIN = import.meta.env.VITE_SKIP_LOGIN === 'true'

function readStoredLogin() {
  if (SKIP_LOGIN) return null
  try {
    const stored = JSON.parse(localStorage.getItem(LOGIN_STORAGE_KEY))
    return stored?.token && stored.user ? stored : null
  } catch {
    return null
  }
}

// This device's login: { token, user, email, picture }, or null. It's kept in
// localStorage so the app also opens while offline.
let current = readStoredLogin()
let onLoginNeeded = () => {}

export function getLogin() {
  return current
}

export function saveLogin(login) {
  current = login
  try {
    localStorage.setItem(LOGIN_STORAGE_KEY, JSON.stringify(login))
    localStorage.setItem(CURRENT_USER_STORAGE_KEY, String(login.user.id))
  } catch {}
}

// The service worker keeps the server's answers for offline use. They belong
// to whoever was logged in. Unsent changes are stored per user and stay.
export async function clearCachedData() {
  if ('caches' in window) await caches.delete('api-cache').catch(() => {})
}

export async function clearLogin() {
  current = null
  localStorage.removeItem(LOGIN_STORAGE_KEY)
  await clearCachedData()
}

// `callback` runs when the server refuses a request for want of a login.
export function setLoginNeededHandler(callback) {
  onLoginNeeded = callback
}

export function reportLoginNeeded() {
  if (!SKIP_LOGIN) onLoginNeeded()
}
