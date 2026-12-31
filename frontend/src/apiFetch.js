import { API_BASE } from './apiBase'
import { getLogin, reportLoginNeeded } from './login'

// fetch() for the server's own addresses, sent as the logged-in user.
export async function apiFetch(path, options = {}) {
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
