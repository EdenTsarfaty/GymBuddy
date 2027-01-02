import { useEffect, useState } from 'react'
import App from '../App'
import { API_BASE } from '../apiBase'
import { apiFetch } from '../apiFetch'
import { SKIP_LOGIN, clearCachedData, clearLogin, getLogin, saveLogin, setLoginNeededHandler } from '../login'
import { removePushRegistration } from '../push'
import LoginScreen from './LoginScreen'

const GREETING_MS = 1700
// The way out in LoginScreen.css takes 1.4s, and this a little more.
const LEAVING_MS = 1450

const WELCOME_BACK_LINES = [
  'Time to start lifting again.',
  'The weights missed you.',
  'Your next set is waiting.',
  "Let's get to work on that body.",
  "Let's break a sweat.",
  'Time to earn those sore muscles.',
  "Those weights won't lift themselves.",
  'Warm up first, then go heavy.',
]

function pickWelcomeBackLine() {
  return WELCOME_BACK_LINES[Math.floor(Math.random() * WELCOME_BACK_LINES.length)]
}

function makeGreeting({ is_new: isNew, user }) {
  if (isNew) return { title: 'Welcome to GymBuddy', line: "Let's get you set up." }
  return {
    title: `Welcome back, ${user.name.trim().split(/\s+/)[0]}`,
    line: pickWelcomeBackLine(),
  }
}

// The client ID of the server's Google login, or null if it has none.
async function fetchGoogleClientId() {
  // Longer than the service worker's 4s, so it can still answer from its cache.
  const res = await fetch(`${API_BASE}/api/auth/config`, { signal: AbortSignal.timeout(6000) })
  // A server from before logins existed.
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`The server answered ${res.status}`)
  const { google_client_id: clientId, login_required: isRequired } = await res.json()
  if (!clientId && isRequired) throw new Error('The server needs a login but has no Google client ID')
  return clientId
}

// Shows the login screen until someone is logged in, and the app after that.
// A server without Google login set up opens the app directly, as does skipping
// the login. Logging out there leads to a login screen with just a button.
function LoginGate() {
  const [login, setLogin] = useState(getLogin)
  // 'checking' the server, 'login', 'greeting' and 'leaving' (the app loads
  // and then appears behind the login screen), or 'app'.
  const [phase, setPhase] = useState(() => (SKIP_LOGIN || getLogin() ? 'app' : 'checking'))
  const [status, setStatus] = useState('ready')
  const [clientId, setClientId] = useState(null)
  const [refusedEmail, setRefusedEmail] = useState(null)
  const [greeting, setGreeting] = useState(null)

  useEffect(() => {
    if (phase !== 'checking') return
    let ignore = false
    fetchGoogleClientId()
      .then((id) => {
        if (ignore) return
        setClientId(id)
        setStatus('ready')
        setPhase(id ? 'login' : 'app')
      })
      .catch(() => {
        if (ignore) return
        setStatus('unreachable')
        setPhase('login')
      })
    return () => { ignore = true }
  }, [phase])

  useEffect(() => {
    if (phase !== 'greeting' && phase !== 'leaving') return
    const timeout = setTimeout(
      () => setPhase(phase === 'greeting' ? 'leaving' : 'app'),
      phase === 'greeting' ? GREETING_MS : LEAVING_MS,
    )
    return () => clearTimeout(timeout)
  }, [phase])

  async function showLogin() {
    await clearLogin()
    setLogin(null)
    setPhase('checking')
  }

  // The login ran out, or was taken away on the server.
  useEffect(() => {
    setLoginNeededHandler(showLogin)
    return () => setLoginNeededHandler(() => {})
  }, [])

  // The name or picture may have changed since. The app shows it next time.
  useEffect(() => {
    const token = getLogin()?.token
    if (!token) return
    apiFetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((me) => { if (me?.user && getLogin()?.token === token) saveLogin({ token, ...me }) })
      .catch(() => {})
  }, [])

  async function handleCode(code) {
    setStatus('busy')
    let res
    try {
      res = await fetch(`${API_BASE}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
        signal: AbortSignal.timeout(15000),
      })
    } catch {
      setStatus('unreachable')
      return
    }
    const body = await res.json().catch(() => null)
    if (!res.ok || !body?.token) {
      setRefusedEmail(body?.refused_email ?? null)
      setStatus(body?.refused_email ? 'refused' : 'failed')
      return
    }
    const { is_new: _, ...newLogin } = body
    // Answers saved before the login may be about other users.
    await clearCachedData()
    saveLogin(newLogin)
    setLogin(newLogin)
    setGreeting(makeGreeting(body))
    setStatus('greeting')
    setPhase('greeting')
  }

  async function logOut() {
    if (!login) {
      setStatus('open')
      setPhase('login')
      return
    }
    await removePushRegistration(login.user.id)
    // This device forgets the login even if the server can't be told.
    await apiFetch('/api/auth/logout', { method: 'POST', signal: AbortSignal.timeout(5000) }).catch(() => {})
    await showLogin()
  }

  function openWithoutLogin() {
    setGreeting({ title: 'Welcome back', line: pickWelcomeBackLine() })
    setStatus('greeting')
    setPhase('greeting')
  }

  const showsApp = phase === 'greeting' || phase === 'leaving' || phase === 'app'
  const showsLogin = phase === 'login' || phase === 'greeting' || phase === 'leaving'

  return (
    <>
      {showsApp && (
        <div
          className={phase === 'app' ? '' : `app-behind-login ${phase === 'leaving' ? 'is-appearing' : ''}`}
          inert={phase !== 'app'}
        >
          <App login={login} onLogOut={logOut} />
        </div>
      )}
      {showsLogin && (
        <LoginScreen
          status={status}
          isLeaving={phase === 'leaving'}
          clientId={clientId}
          refusedEmail={refusedEmail}
          greeting={greeting}
          onCode={handleCode}
          onFailed={() => setStatus('failed')}
          onUnreachable={() => setStatus('unreachable')}
          onOpen={openWithoutLogin}
          onRetry={() => setPhase('checking')}
        />
      )}
    </>
  )
}

export default LoginGate
