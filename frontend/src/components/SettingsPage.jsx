import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import BugIcon from './icons/BugIcon'
import ChevronLeftIcon from './icons/ChevronLeftIcon'
import EyeIcon from './icons/EyeIcon'
import EyeOffIcon from './icons/EyeOffIcon'
import MonitorIcon from './icons/MonitorIcon'
import MoonIcon from './icons/MoonIcon'
import SunIcon from './icons/SunIcon'
import XIcon from './icons/XIcon'
import { API_BASE } from '../apiBase'
import { describeDevice, getPushStatus, sendTestPush, subscribeToPush } from '../push'

const THEME_MODES = ['light', 'dark', 'system']

function UserPicker({ users, currentUser, onChangeUser, disabled }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    function handleClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  if (!currentUser) return null

  return (
    <div className="settings-row">
      <span className={`settings-row-label ${disabled ? 'is-disabled' : ''}`}>User</span>
      <div className="dropdown-picker" ref={ref}>
        <button
          className={`dropdown-picker-pill ${open ? 'is-open' : ''}`}
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={disabled}
        >
          <span>{currentUser.name}</span>
          <span className={`dropdown-picker-chevron ${open ? 'is-open' : ''}`}>
            <ChevronLeftIcon size={12} />
          </span>
        </button>

        {open && (
          <div className="dropdown-picker-menu" role="listbox">
            {users.filter(u => u.id !== currentUser.id).map((user, i) => (
              <div key={user.id}>
                {i > 0 && <div className="dropdown-picker-separator" />}
                <button
                  className="dropdown-picker-option"
                  role="option"
                  aria-selected={false}
                  onClick={() => { onChangeUser(user); setOpen(false) }}
                >
                  {user.name}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

const MUSIC_PROVIDERS = [
  { id: 'none', name: 'None' },
  { id: 'spotify', name: 'Spotify' },
]

// Same dropdown shape/behavior as UserPicker above (open state, click-outside
// to close, filters the current selection out of its own menu) — just
// pointed at a fixed option list instead of the users array.
function MusicProviderPicker({ value, onChange, disabled }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    function handleClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  const current = MUSIC_PROVIDERS.find((p) => p.id === value) || MUSIC_PROVIDERS[0]

  return (
    <div className="settings-row">
      <div className="settings-row-label-group">
        <span className={`settings-row-label ${disabled ? 'is-disabled' : ''}`}>Music Provider</span>
        <span className={`settings-row-sublabel ${disabled ? 'is-disabled' : ''}`}>Lets you add homescreen shortcuts to your favorite playlists or podcasts</span>
      </div>
      <div className="dropdown-picker" ref={ref}>
        <button
          className={`dropdown-picker-pill ${open ? 'is-open' : ''}`}
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={disabled}
        >
          <span>{current.name}</span>
          <span className={`dropdown-picker-chevron ${open ? 'is-open' : ''}`}>
            <ChevronLeftIcon size={12} />
          </span>
        </button>

        {open && (
          <div className="dropdown-picker-menu" role="listbox">
            {MUSIC_PROVIDERS.filter((p) => p.id !== current.id).map((provider, i) => (
              <div key={provider.id}>
                {i > 0 && <div className="dropdown-picker-separator" />}
                <button
                  className="dropdown-picker-option"
                  role="option"
                  aria-selected={false}
                  onClick={() => { onChange(provider.id); setOpen(false) }}
                >
                  {provider.name}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

const MINUTE_OPTIONS = ['00', '15', '30', '45']
const PROTEIN_HOUR_OPTIONS = [0, 1, 2, 3]
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function proteinDescription({ protein_reminder, protein_reminder_mode, protein_reminder_days: days, protein_reminder_time: time }) {
  if (!protein_reminder) return 'Get a reminder after each workout, or on the days you choose.'
  if (protein_reminder_mode !== 'schedule') {
    return 'A protein reminder will be sent after a workout has been finished, using the delay set below.'
  }
  if (days.length === 0) return 'Pick at least one day.'
  if (!time) return 'Pick a time.'
  let when = 'every day'
  if (days.length === 1) when = `every ${days[0]}`
  else if (days.length < WEEKDAYS.length) {
    const short = days.map((day) => day.slice(0, 3))
    when = `every ${short.slice(0, -1).join(', ')} and ${short.at(-1)}`
  }
  return `A protein reminder will be sent ${when} at ${time}.`
}

const PUSH_STATUS_TEXT = {
  on: (device) => `Notifications are on for ${device}.`,
  off: (device) => <>Notifications are <strong>not</strong> on for {device}.</>,
  blocked: (device) => `Notifications are blocked on ${device}.`,
  unsupported: (device) => `Notifications aren't available on ${device}.`,
  unknown: (device) => `Couldn't check notifications for ${device}.`,
}

function usePushStatus(userId) {
  const [status, setStatus] = useState(null)
  const [device, setDevice] = useState('this device')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('')

  useEffect(() => {
    let ignore = false
    Promise.all([getPushStatus(userId), describeDevice()]).then(([nextStatus, nextDevice]) => {
      if (ignore) return
      setStatus(nextStatus)
      setDevice(nextDevice)
    })
    return () => { ignore = true }
  }, [userId])

  async function turnOn() {
    setBusy(true)
    setResult('')
    const subscribed = await subscribeToPush(userId)
    const nextStatus = await getPushStatus(userId)
    setStatus(nextStatus)
    if (!subscribed && nextStatus !== 'blocked') setResult("Couldn't turn them on.")
    setBusy(false)
  }

  async function sendTest() {
    setBusy(true)
    setResult('')
    const sent = await sendTestPush(userId)
    setStatus(await getPushStatus(userId))
    setResult(sent ? 'Sent. It should arrive in a few seconds.' : "The test couldn't be sent.")
    setBusy(false)
  }

  return { status, device, busy, result, turnOn, sendTest }
}

function PushStatus({ status, device, busy, result, turnOn, sendTest }) {
  return (
    <div className="push-status" role="status">
      <span className={`push-status-text ${status ? `is-${status}` : ''}`}>
        {status ? PUSH_STATUS_TEXT[status](device) : 'Checking notifications…'}
      </span>
      {status === 'off' && (
        <button type="button" className="push-status-link" onClick={turnOn} disabled={busy}>
          Press here to turn them on
        </button>
      )}
      {status === 'on' && (
        <button type="button" className="push-status-link" onClick={sendTest} disabled={busy}>
          Send a test notification
        </button>
      )}
      {result && <span className="push-status-result">{result}</span>}
    </div>
  )
}

function ReminderModal({ userId, initialValues, onSave, onClose }) {
  const push = usePushStatus(userId)
  const [values, setValues] = useState({
    workout_reminder: !!initialValues.workout_reminder,
    workout_reminder_time: initialValues.workout_reminder_time || '08:00',
    protein_reminder: !!initialValues.protein_reminder,
    protein_reminder_delay_minutes: initialValues.protein_reminder_delay_minutes || 60,
    protein_reminder_mode: initialValues.protein_reminder_mode || 'after_workout',
    protein_reminder_days: initialValues.protein_reminder_days || WEEKDAYS,
    protein_reminder_time: initialValues.protein_reminder_time || '12:00',
  })
  const isScheduled = values.protein_reminder_mode === 'schedule'
  const isIncomplete = values.protein_reminder && isScheduled
    && (values.protein_reminder_days.length === 0 || !values.protein_reminder_time)

  // Ticking a reminder also sets this device up, so the permission prompt
  // shows while the status message is on screen to reflect the answer.
  function toggle(id) {
    const isTicking = !values[id]
    setValues((prev) => ({ ...prev, [id]: isTicking }))
    if (isTicking && !push.busy && !['on', 'blocked', 'unsupported'].includes(push.status)) push.turnOn()
  }

  function setProteinDays(days) {
    setValues((prev) => ({ ...prev, protein_reminder_days: days }))
  }

  function toggleProteinDay(day) {
    const days = values.protein_reminder_days
    setProteinDays(WEEKDAYS.filter((d) => (d === day ? !days.includes(d) : days.includes(d))))
  }

  function handleSave() {
    onSave(values)
    onClose()
  }

  const proteinHours = Math.floor(values.protein_reminder_delay_minutes / 60)
  const proteinMinutes = values.protein_reminder_delay_minutes % 60

  function setProteinDelay(hours, minutes) {
    setValues((prev) => ({ ...prev, protein_reminder_delay_minutes: hours * 60 + minutes }))
  }

  return createPortal(
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal-wrap" onMouseDown={(e) => e.stopPropagation()}>
        <button className="modal-close-btn" onClick={onClose} aria-label="Close">✕</button>
        <div className="modal-box goals-modal reminders-modal">
          <div className="goals-list">
            <PushStatus {...push} />

            <div className="reminder-option">
              <label className={`goals-option ${values.workout_reminder ? 'is-checked' : ''}`}>
                <input
                  type="checkbox"
                  className="goals-checkbox"
                  checked={values.workout_reminder}
                  onChange={() => toggle('workout_reminder')}
                />
                <span className="goals-checkbox-box" aria-hidden="true" />
                <span className="goals-option-label">Workout day</span>
              </label>
              <span className="reminder-option-description">
                {values.workout_reminder
                  ? 'A reminder will be sent on a workout day, at the time set below.'
                  : 'Get a reminder on your workout days, at a time you choose.'}
              </span>
              {values.workout_reminder && (
                <input
                  type="time"
                  className="reminder-time-input"
                  value={values.workout_reminder_time}
                  onChange={(e) => setValues((prev) => ({ ...prev, workout_reminder_time: e.target.value }))}
                />
              )}
            </div>

            <div className="reminder-option">
              <label className={`goals-option ${values.protein_reminder ? 'is-checked' : ''}`}>
                <input
                  type="checkbox"
                  className="goals-checkbox"
                  checked={values.protein_reminder}
                  onChange={() => toggle('protein_reminder')}
                />
                <span className="goals-checkbox-box" aria-hidden="true" />
                <span className="goals-option-label">Take protein</span>
              </label>
              {values.protein_reminder && (
                <div className="theme-toggle-pill reminder-mode-pill" role="radiogroup" aria-label="When to send it">
                  <div className="theme-toggle-thumb" style={{ transform: `translateX(${isScheduled ? 100 : 0}%)` }} />
                  {[['after_workout', 'After workout'], ['schedule', 'Schedule']].map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={values.protein_reminder_mode === mode}
                      className={`theme-toggle-option ${values.protein_reminder_mode === mode ? 'is-active' : ''}`}
                      onClick={() => setValues((prev) => ({ ...prev, protein_reminder_mode: mode }))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              <span className="reminder-option-description">
                {proteinDescription(values)}
              </span>
              {values.protein_reminder && isScheduled && (
                <div className="reminder-schedule">
                  <div className="regen-day-group">
                    {WEEKDAYS.map((day) => {
                      const isOn = values.protein_reminder_days.includes(day)
                      return (
                        <button
                          key={day}
                          type="button"
                          className={`regen-day-btn ${isOn ? 'is-active' : ''}`}
                          aria-pressed={isOn}
                          aria-label={day}
                          onClick={() => toggleProteinDay(day)}
                        >
                          {day.slice(0, 3)}
                        </button>
                      )
                    })}
                  </div>
                  <div className="reminder-schedule-footer">
                    <input
                      type="time"
                      className="reminder-time-input"
                      aria-label="Time"
                      value={values.protein_reminder_time}
                      onChange={(e) => setValues((prev) => ({ ...prev, protein_reminder_time: e.target.value }))}
                    />
                    <button
                      type="button"
                      className="reminder-days-shortcut"
                      disabled={values.protein_reminder_days.length === WEEKDAYS.length}
                      onClick={() => setProteinDays(WEEKDAYS)}
                    >
                      All days
                    </button>
                    <button
                      type="button"
                      className="reminder-days-shortcut"
                      disabled={values.protein_reminder_days.length === 0}
                      onClick={() => setProteinDays([])}
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
              {values.protein_reminder && !isScheduled && (
                <div className="reminder-time-row">
                  <select
                    className="reminder-time-select"
                    value={proteinHours}
                    onChange={(e) => setProteinDelay(Number(e.target.value), proteinMinutes)}
                  >
                    {PROTEIN_HOUR_OPTIONS.map((h) => (
                      <option key={h} value={h}>{h}h</option>
                    ))}
                  </select>
                  <select
                    className="reminder-time-select"
                    value={String(proteinMinutes).padStart(2, '0')}
                    onChange={(e) => setProteinDelay(proteinHours, Number(e.target.value))}
                  >
                    {MINUTE_OPTIONS.map((m) => (
                      <option key={m} value={m}>{m}m</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
          <button className="goals-save-btn" onClick={handleSave} disabled={isIncomplete}>Save</button>
        </div>
      </div>
    </div>,
    document.body
  )
}

function todayISODate() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatFreezeDate(iso) {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

function StreakGuardianPasswordModal({ title, description, submitLabel = 'Accept', onSubmit, onSuccess, onClose }) {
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
    const result = await onSubmit(password)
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
            {description && (
              <span className="reminder-option-description streak-freeze-description">{description}</span>
            )}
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

function StreakFreezeModal({ onActivate, onClose, guardianEnabled, userId, onGuardianChange }) {
  const [date, setDate] = useState('')
  const [showError, setShowError] = useState(false)
  const [guardianSetupOpen, setGuardianSetupOpen] = useState(false)
  const [guardianDisableOpen, setGuardianDisableOpen] = useState(false)
  const [guardianVerifyOpen, setGuardianVerifyOpen] = useState(false)

  function handleActivate() {
    if (!date) {
      setShowError(true)
      return
    }
    if (guardianEnabled) {
      setGuardianVerifyOpen(true)
      return
    }
    onActivate(date)
    onClose()
  }

  async function submitGuardianPassword(endpoint, password) {
    try {
      const res = await fetch(`${API_BASE}/api/streak-guardian/${endpoint}`, {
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

  return (
    <>
      {createPortal(
        <div className="modal-overlay" onMouseDown={onClose}>
          <div className="modal-wrap" onMouseDown={(e) => e.stopPropagation()}>
            <button className="modal-close-btn" onClick={onClose} aria-label="Close">✕</button>
            <div className="modal-box goals-modal streak-freeze-modal">
              <h2 className="regen-title">Streak Freeze</h2>
              <span className="reminder-option-description streak-freeze-description streak-freeze-intro">
                Freezes your streak from being lost during times you are unable to attend to the gym —
                exams, travel, work, etc.
              </span>
              <div className="goals-list">
                <div className="regen-row">
                  <span className="regen-label">Return date</span>
                  <input
                    type="date"
                    className={`reminder-time-input streak-freeze-date-input ${showError ? 'is-error' : ''}`}
                    min={todayISODate()}
                    value={date}
                    onChange={(e) => { setDate(e.target.value); setShowError(false) }}
                  />
                </div>
                {showError && (
                  <span className="streak-freeze-error">
                    Choosing a date is required — knowing exactly when you're coming back makes it far more
                    likely that you actually will.
                  </span>
                )}

                <div className="regen-row">
                  <span className="regen-label">Streak Guardian</span>
                  <div className="streak-guardian-control">
                    {guardianEnabled ? (
                      <>
                        <button
                          type="button"
                          className="streak-guardian-remove-btn"
                          onClick={() => setGuardianDisableOpen(true)}
                          aria-label="Disable Streak Guardian"
                        >
                          <XIcon size={16} />
                        </button>
                        <button type="button" className="streak-guardian-status-btn" disabled>
                          Activated
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="bio-edit-btn streak-freeze-btn"
                        onClick={() => setGuardianSetupOpen(true)}
                      >
                        Set up
                      </button>
                    )}
                  </div>
                </div>
                <span className="reminder-option-description streak-freeze-description streak-guardian-caption">
                  Require a trusted person's password before streak freeze can be turned on.
                </span>
              </div>
              <button className="goals-save-btn" onClick={handleActivate}>Activate</button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {guardianSetupOpen && (
        <StreakGuardianPasswordModal
          title="Set Up Streak Guardian"
          description="Choose a password only your guardian knows — it'll be required to turn streak freeze on."
          submitLabel="Accept"
          onSubmit={(password) => submitGuardianPassword('setup', password)}
          onSuccess={() => onGuardianChange(true)}
          onClose={() => setGuardianSetupOpen(false)}
        />
      )}

      {guardianDisableOpen && (
        <StreakGuardianPasswordModal
          title="Disable Streak Guardian"
          description="Enter the guardian password to remove this lock."
          submitLabel="Accept"
          onSubmit={(password) => submitGuardianPassword('disable', password)}
          onSuccess={() => onGuardianChange(false)}
          onClose={() => setGuardianDisableOpen(false)}
        />
      )}

      {guardianVerifyOpen && (
        <StreakGuardianPasswordModal
          title="Enter Streak Guardian Password"
          description="This streak freeze is locked. Enter the guardian password to activate it."
          submitLabel="Activate"
          onSubmit={(password) => submitGuardianPassword('verify', password)}
          onSuccess={() => { onActivate(date); onClose() }}
          onClose={() => setGuardianVerifyOpen(false)}
        />
      )}
    </>
  )
}

function SettingsPage({ themeMode, onChangeThemeMode, onChangeBeginnerMode, onEditPlan, onEditProfile, musicProvider, onChangeMusicProvider, version, reportBugUrl, isOffline, users, currentUser, onChangeUser, flashStreakFreeze, onStreakFreezeChange }) {
  const activeIndex = THEME_MODES.indexOf(themeMode)
  const [profile, setProfile] = useState({
    age: null, height: null, weight: null, goals: [],
    workout_reminder: 0, workout_reminder_time: '08:00',
    protein_reminder: 0, protein_reminder_delay_minutes: 60,
    streak_freeze_until: null,
    streak_guardian_enabled: false,
  })
  const [remindersOpen, setRemindersOpen] = useState(false)
  const [streakFreezeOpen, setStreakFreezeOpen] = useState(false)
  const [streakFreezeFlashing, setStreakFreezeFlashing] = useState(false)

  useEffect(() => {
    if (!flashStreakFreeze) return
    setStreakFreezeFlashing(true)
    const timeout = setTimeout(() => setStreakFreezeFlashing(false), 1400)
    return () => clearTimeout(timeout)
  }, [flashStreakFreeze])

  useEffect(() => {
    if (!currentUser) return
    fetch(`${API_BASE}/api/profile?user_id=${currentUser.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
      if (data) {
        setProfile({ ...data, goals: data.goals || [] })
        onChangeBeginnerMode(!!data.beginner_mode)
      }
    })
      .catch(() => {})
    // Only a user switch should load the profile again, not a new callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser])

  function saveReminders(values) {
    // The reminders belong to the user, not this device: they're saved even if
    // it can't get notifications, since the user's other devices may.
    const updated = { ...profile, ...values, user_id: currentUser?.id }
    setProfile(updated)
    fetch(`${API_BASE}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    }).catch(() => {})
  }

  function saveStreakFreeze(date) {
    const updated = { ...profile, streak_freeze_until: date, user_id: currentUser?.id }
    setProfile(updated)
    fetch(`${API_BASE}/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    })
      .then(() => onStreakFreezeChange?.())
      .catch(() => {})
  }

  return (
    <div className="settings-list">
      <UserPicker users={users} currentUser={currentUser} onChangeUser={onChangeUser} disabled={isOffline} />

      <div className="settings-separator" />

      <div className="settings-row">
        <span className="settings-row-label">Theme</span>
        <div className="theme-toggle-pill" role="radiogroup" aria-label="Theme">
          <div
            className="theme-toggle-thumb"
            style={{ transform: `translateX(${activeIndex * 100}%)` }}
          />
          <button
            type="button"
            role="radio"
            aria-checked={themeMode === 'light'}
            className={`theme-toggle-option ${themeMode === 'light' ? 'is-active' : ''}`}
            onClick={() => onChangeThemeMode('light')}
          >
            <SunIcon size={14} />
            Light
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={themeMode === 'dark'}
            className={`theme-toggle-option ${themeMode === 'dark' ? 'is-active' : ''}`}
            onClick={() => onChangeThemeMode('dark')}
          >
            <MoonIcon size={14} />
            Dark
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={themeMode === 'system'}
            className={`theme-toggle-option ${themeMode === 'system' ? 'is-active' : ''}`}
            onClick={() => onChangeThemeMode('system')}
          >
            <MonitorIcon size={14} />
            System
          </button>
        </div>
      </div>

      <div className="settings-separator" />

      <div className="settings-row">
        <span className={`settings-row-label ${isOffline ? 'is-disabled' : ''}`}>User workout profile</span>
        <button className="bio-edit-btn regen-settings-btn" disabled={isOffline} onClick={onEditProfile}>Edit profile</button>
      </div>

      <div className="settings-separator" />

      <div className="settings-row">
        <span className={`settings-row-label ${isOffline ? 'is-disabled' : ''}`}>Workout plan</span>
        <button className="bio-edit-btn regen-settings-btn" disabled={isOffline} onClick={onEditPlan}>Edit Plan</button>
      </div>

      <div className="settings-separator" />

      <div className="settings-row">
        <span className={`settings-row-label ${isOffline ? 'is-disabled' : ''}`}>Reminders</span>
        <button className="bio-edit-btn" disabled={isOffline} onClick={() => setRemindersOpen(true)}>Edit</button>
      </div>

      {remindersOpen && (
        <ReminderModal
          userId={currentUser?.id}
          initialValues={profile}
          onSave={saveReminders}
          onClose={() => setRemindersOpen(false)}
        />
      )}

      <div className="settings-separator" />

      <div className={`settings-row ${streakFreezeFlashing ? 'is-flashing' : ''}`}>
        <span className={`settings-row-label ${isOffline ? 'is-disabled' : ''}`}>Streak Freeze</span>
        <div className="bio-row-right">
          {profile.streak_freeze_until && (
            <span className="streak-freeze-active-until">active until {formatFreezeDate(profile.streak_freeze_until)}</span>
          )}
          <button
            className="bio-edit-btn streak-freeze-btn"
            disabled={isOffline}
            onClick={() => (profile.streak_freeze_until ? saveStreakFreeze(null) : setStreakFreezeOpen(true))}
          >
            {profile.streak_freeze_until ? 'Deactivate' : 'Activate'}
          </button>
        </div>
      </div>

      {streakFreezeOpen && (
        <StreakFreezeModal
          onActivate={saveStreakFreeze}
          onClose={() => setStreakFreezeOpen(false)}
          guardianEnabled={profile.streak_guardian_enabled}
          userId={currentUser?.id}
          onGuardianChange={(enabled) => setProfile((p) => ({ ...p, streak_guardian_enabled: enabled }))}
        />
      )}

      <div className="settings-separator" />

      <MusicProviderPicker
        value={musicProvider}
        onChange={onChangeMusicProvider}
        disabled={isOffline}
      />

      <div className="settings-separator" />

      <div className="settings-row">
        <span className="settings-row-label">Current version</span>
        <a
          className="settings-row-value settings-row-link"
          href="https://github.com/EdenTsarfaty/GymBuddy"
          target="_blank"
          rel="noopener noreferrer"
        >{version}</a>
      </div>

      <div className="settings-row">
        <span className="settings-row-label">Report bug</span>
        <a
          className="bio-edit-btn report-bug-btn"
          href={reportBugUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Report a bug"
        >
          <BugIcon size={16} />
          Report
        </a>
      </div>
    </div>
  )
}

export default SettingsPage
