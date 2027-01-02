import { useEffect, useRef, useState } from 'react'
import { askGoogleForCode, loadGoogleScript } from '../googleLogin'
import GoogleIcon from './icons/GoogleIcon'
import Logo from './Logo'
import { makeRowsAbove, makeRowsBelow } from './loginIconRows'
import './LoginScreen.css'

// How much of the screen is above and below the slant's edge, measured straight
// away from it. Must match LoginScreen.css: the 800px and the pivot's formulas.
function getSlantHeights() {
  const { innerWidth: width, innerHeight: height } = window
  const pivot = width < 800
    ? Math.min(height * 0.583, height - 300)
    : Math.min(height * 0.87, Math.max(24, height / 2 - 162) + (width - 359) * 0.5774)
  return { above: pivot * 0.87, below: width * 0.5 + (height - pivot) * 0.87 }
}

function IconRows({ rows, isBelow }) {
  return (
    <div className={`login-rows ${isBelow ? 'is-below' : ''}`}>
      {rows.map((style, i) => <i key={i} style={style} />)}
    </div>
  )
}

function GoogleButton({ clientId, onCode, onLoadError, onError }) {
  const [isLoaded, setIsLoaded] = useState(false)
  const onLoadErrorRef = useRef(onLoadError)

  useEffect(() => {
    onLoadErrorRef.current = onLoadError
  })

  useEffect(() => {
    let cancelled = false
    loadGoogleScript()
      .then(() => { if (!cancelled) setIsLoaded(true) })
      .catch(() => { if (!cancelled) onLoadErrorRef.current() })
    return () => { cancelled = true }
  }, [])

  return (
    <button
      type="button"
      className="login-google"
      disabled={!isLoaded}
      onClick={() => askGoogleForCode(clientId, { onCode, onError })}
    >
      <GoogleIcon size={18} />
      Sign in with Google
    </button>
  )
}

function Message({ title, children }) {
  return (
    <div className="login-message">
      <b>{title}</b>
      <span>{children}</span>
    </div>
  )
}

// `status` is 'ready', 'busy', 'greeting', 'refused', 'failed', 'unreachable', or
// 'open' when no login is needed.
// While `isLeaving`, the slant turns until it fills the screen, then fades out.
function LoginScreen({ status, isLeaving, clientId, refusedEmail, greeting, onCode, onFailed, onUnreachable, onOpen, onRetry }) {
  const [rows] = useState(() => {
    const { above, below } = getSlantHeights()
    return { above: makeRowsAbove(above), below: makeRowsBelow(below) }
  })
  const iconRows = (
    <div className="login-slant-still">
      <IconRows rows={rows.above} />
      {/* Only seen on the way out, so not kept moving until it's near. */}
      {status === 'greeting' && <IconRows rows={rows.below} isBelow />}
    </div>
  )

  return (
    <div className={`login-screen ${status === 'greeting' ? 'is-greeting' : ''} ${isLeaving ? 'is-leaving' : ''}`}>
      <div className="login-slant-layer" aria-hidden="true">
        <div className="login-slant login-slant-trail">{iconRows}</div>
        <div className="login-slant">{iconRows}</div>
      </div>

      <main className="login-content">
        <div className="login-logo"><Logo /></div>
        <div className="login-side">
          <h1 className="login-title">GymBuddy</h1>
          <p className="login-hint">{status === 'open' ? 'Ready for your next workout?' : 'Log in to see your workouts.'}</p>

          <div className="login-actions" role="status">
            {status === 'open' && (
              <button type="button" className="login-btn" onClick={onOpen}>Open GymBuddy</button>
            )}
            {status === 'busy' && <div className="login-busy">Logging in…</div>}
            {status === 'greeting' && (
              <div className="login-greeting">
                <b>{greeting.title}</b>
                <span>{greeting.line}</span>
              </div>
            )}
            {status === 'refused' && (
              <Message title="This account doesn't have access">
                Ask the server's owner to add {refusedEmail}, or sign in with a different account.
              </Message>
            )}
            {status === 'failed' && <Message title="Login didn't work">Please try again.</Message>}
            {status === 'unreachable' && (
              <>
                <Message title="Can't reach the server">Check your internet connection and that Tailscale is on.</Message>
                <button type="button" className="login-btn" onClick={onRetry}>Try again</button>
              </>
            )}
            {(status === 'ready' || status === 'refused' || status === 'failed') && (
              <GoogleButton clientId={clientId} onCode={onCode} onLoadError={onUnreachable} onError={onFailed} />
            )}
            {status === 'ready' && <div className="login-note">Only invited Google accounts can log in.</div>}
          </div>
        </div>
      </main>
    </div>
  )
}

export default LoginScreen
