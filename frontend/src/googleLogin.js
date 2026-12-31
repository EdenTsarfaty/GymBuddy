const SCRIPT_URL = 'https://accounts.google.com/gsi/client?hl=en'

let scriptPromise = null

export function loadGoogleScript() {
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_URL
    script.async = true
    script.onload = resolve
    script.onerror = () => {
      // Forgotten, so that trying again loads it again.
      scriptPromise = null
      script.remove()
      reject(new Error("Google's login script could not be loaded"))
    }
    document.head.append(script)
  })
  return scriptPromise
}

// Opens Google's popup, which gives a one-time code that only the server can
// use. The script must be loaded already: browsers block a popup that doesn't
// open right after a click.
export function askGoogleForCode(clientId, { onCode, onError }) {
  window.google.accounts.oauth2.initCodeClient({
    client_id: clientId,
    scope: 'openid email profile',
    ux_mode: 'popup',
    callback: ({ code, error }) => {
      if (code) onCode(code)
      // Pressing Cancel in the popup isn't a problem to report.
      else if (error !== 'access_denied') onError()
    },
    error_callback: ({ type }) => { if (type !== 'popup_closed') onError() },
  }).requestCode()
}
