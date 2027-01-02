import { useState } from 'react'
import { createPortal } from 'react-dom'
import { apiFetch } from '../apiFetch'
import EyeIcon from './icons/EyeIcon'
import EyeOffIcon from './icons/EyeOffIcon'

const PURPOSES = {
  setup: {
    title: 'Set Up Streak Guardian',
    description: "Choose a password only your guardian knows. It'll be required to turn streak freeze on.",
    submitLabel: 'Accept',
  },
  disable: {
    title: 'Disable Streak Guardian',
    description: 'Enter the guardian password to remove this lock.',
    submitLabel: 'Accept',
  },
  verify: {
    title: 'Enter Streak Guardian Password',
    description: 'This streak freeze is locked. Enter the guardian password to activate it.',
    submitLabel: 'Activate',
  },
}

async function submitPassword(purpose, userId, password) {
  try {
    const res = await apiFetch(`/api/streak-guardian/${purpose}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, password }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: data.error }
    return { ok: true }
  } catch {
    return { ok: false, error: 'Could not reach the server.' }
  }
}

// `purpose` is 'setup', 'disable' or 'verify'.
function StreakGuardianPasswordModal({ purpose, userId, onSuccess, onClose }) {
  const { title, description, submitLabel } = PURPOSES[purpose]
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  async function handleSubmit() {
    if (!password) {
      setError('A password is required.')
      return
    }
    setSubmitting(true)
    const result = await submitPassword(purpose, userId, password)
    setSubmitting(false)
    if (!result?.ok) {
      setError(result?.error || 'Something went wrong.')
      return
    }
    onSuccess?.()
    onClose()
  }

  return createPortal(
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal-wrap" onMouseDown={(e) => e.stopPropagation()}>
        <button className="modal-close-btn" onClick={onClose} aria-label="Close">✕</button>
        <div className="modal-box goals-modal streak-freeze-modal">
          <h2 className="regen-title">{title}</h2>
          <div className="goals-list">
            <span className="reminder-option-description streak-freeze-description">{description}</span>
            <div className="streak-guardian-password-field">
              <input
                type={showPassword ? 'text' : 'password'}
                className={`reminder-time-input streak-guardian-password-input ${error ? 'is-error' : ''}`}
                placeholder="Password"
                autoFocus
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError('') }}
                onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit() }}
              />
              <button
                type="button"
                className="streak-guardian-password-toggle"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                {showPassword ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
              </button>
            </div>
            {error && <span className="streak-freeze-error">{error}</span>}
          </div>
          <div className="streak-guardian-modal-actions">
            <button type="button" className="streak-freeze-suspend-btn" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="button" className="goals-save-btn" onClick={handleSubmit} disabled={submitting}>
              {submitLabel}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default StreakGuardianPasswordModal
