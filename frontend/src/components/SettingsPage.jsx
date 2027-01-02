import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import MonitorIcon from './icons/MonitorIcon'
import MoonIcon from './icons/MoonIcon'
import SunIcon from './icons/SunIcon'
import XIcon from './icons/XIcon'
import DateField from './DateField'
import MusicProviderPicker from './MusicProviderPicker'
import UserCard from './UserCard'
import PushStatus from './PushStatus'
import SettingsAbout from './SettingsAbout'
import StreakGuardianPasswordModal from './StreakGuardianPasswordModal'
import { apiFetch } from '../apiFetch'
import { WEEKDAYS, formatFreezeDate, planSummary, reminderSummary, todayISODate } from '../settingsText'
import { useProfile } from '../useProfile'
import { usePushStatus } from '../usePushStatus'

const THEME_MODES = ['light', 'dark', 'system']

const MINUTE_OPTIONS = ['00', '15', '30', '45']
const PROTEIN_HOUR_OPTIONS = [0, 1, 2, 3]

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
    if (isTicking) push.turnOnIfPossible()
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

function StreakFreezeModal({ onActivate, onClose, guardianEnabled, userId, onGuardianChange }) {
  const [date, setDate] = useState('')
  const [showError, setShowError] = useState(false)
  // What the guardian's password is being asked for, if it is.
  const [guardianPurpose, setGuardianPurpose] = useState(null)

  function handleActivate() {
    if (!date) {
      setShowError(true)
      return
    }
    if (guardianEnabled) {
      setGuardianPurpose('verify')
      return
    }
    onActivate(date)
    onClose()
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
                  <DateField
                    label="Return date"
                    className={`reminder-time-input streak-freeze-date-input ${showError ? 'is-error' : ''}`}
                    min={todayISODate()}
                    value={date}
                    onChange={(next) => { setDate(next); setShowError(false) }}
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
                          onClick={() => setGuardianPurpose('disable')}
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
                        onClick={() => setGuardianPurpose('setup')}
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

      {guardianPurpose && (
        <StreakGuardianPasswordModal
          purpose={guardianPurpose}
          userId={userId}
          onSuccess={() => {
            if (guardianPurpose === 'verify') { onActivate(date); onClose() }
            else onGuardianChange(guardianPurpose === 'setup')
          }}
          onClose={() => setGuardianPurpose(null)}
        />
      )}
    </>
  )
}

const EMPTY_PROFILE = {
  workout_reminder: 0, workout_reminder_time: '08:00',
  protein_reminder: 0, protein_reminder_delay_minutes: 60,
  streak_freeze_until: null,
  streak_guardian_enabled: false,
}

// The phone's settings. Desktop has SettingsWide. `planDays` are described in
// settingsText.js.
function SettingsPage({ planDays, themeMode, onChangeThemeMode, onChangeBeginnerMode, onEditPlan, onEditProfile, musicProvider, onChangeMusicProvider, version, reportBugUrl, isOffline, users, currentUser, onChangeUser, googlePicture, hasLogin, onLogOut, flashStreakFreeze, onStreakFreezeChange }) {
  const activeIndex = THEME_MODES.indexOf(themeMode)
  const { profile: loadedProfile, isLoading, isLocked, setProfile } = useProfile(currentUser, (loaded) => onChangeBeginnerMode(!!loaded.beginner_mode))
  const profile = loadedProfile ?? EMPTY_PROFILE
  const isProfileLocked = isOffline || isLocked
  const [remindersOpen, setRemindersOpen] = useState(false)
  const [streakFreezeOpen, setStreakFreezeOpen] = useState(false)
  const [streakFreezeFlashing, setStreakFreezeFlashing] = useState(false)

  useEffect(() => {
    if (!flashStreakFreeze) return
    setStreakFreezeFlashing(true)
    const timeout = setTimeout(() => setStreakFreezeFlashing(false), 1400)
    return () => clearTimeout(timeout)
  }, [flashStreakFreeze])

  function saveReminders(values) {
    // The reminders belong to the user, not this device: they're saved even if
    // it can't get notifications, since the user's other devices may.
    const updated = { ...profile, ...values, user_id: currentUser?.id }
    setProfile(updated)
    apiFetch(`/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    }).catch(() => {})
  }

  function saveStreakFreeze(date) {
    const updated = { ...profile, streak_freeze_until: date, user_id: currentUser?.id }
    setProfile(updated)
    apiFetch(`/api/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    })
      .then(() => onStreakFreezeChange?.())
      .catch(() => {})
  }

  return (
    <div className="settings-list">
      <UserCard
        key={currentUser?.id}
        user={currentUser}
        users={users}
        profile={loadedProfile}
        isLoading={isLoading}
        isOffline={isOffline}
        onEditProfile={onEditProfile}
        onChangeUser={onChangeUser}
        googlePicture={googlePicture}
        hasLogin={hasLogin}
        onLogOut={onLogOut}
      />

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
        <div className="settings-row-label-group">
          <span className={`settings-row-label ${isOffline ? 'is-disabled' : ''}`}>Workout plan</span>
          <span className={`settings-row-sublabel ${isOffline ? 'is-disabled' : ''}`}>{planSummary(planDays.length)}</span>
        </div>
        <button className="bio-edit-btn regen-settings-btn" disabled={isOffline} onClick={onEditPlan}>Edit Plan</button>
      </div>

      <div className="settings-separator" />

      <div className="settings-row">
        <div className="settings-row-label-group">
          <span className={`settings-row-label ${isProfileLocked ? 'is-disabled' : ''}`}>Reminders</span>
          {/* Keeps its line while loading, so the rows below don't move. */}
          <span className={`settings-row-sublabel ${isProfileLocked ? 'is-disabled' : ''}`}>{loadedProfile ? reminderSummary(profile) : '\u00a0'}</span>
        </div>
        <button className="bio-edit-btn" disabled={isProfileLocked} onClick={() => setRemindersOpen(true)}>Edit</button>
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
        <div className="settings-row-label-group">
          <span className={`settings-row-label ${isProfileLocked ? 'is-disabled' : ''}`}>Streak Freeze</span>
          <span className={`settings-row-sublabel ${isProfileLocked ? 'is-disabled' : ''} ${profile.streak_freeze_until ? 'is-highlighted' : ''}`}>
            {profile.streak_freeze_until ? `Active until ${formatFreezeDate(profile.streak_freeze_until)}` : "Keeps your streak while you're away"}
          </span>
        </div>
        <button
          className="bio-edit-btn streak-freeze-btn"
          disabled={isProfileLocked}
          onClick={() => (profile.streak_freeze_until ? saveStreakFreeze(null) : setStreakFreezeOpen(true))}
        >
          {profile.streak_freeze_until ? 'Deactivate' : 'Activate'}
        </button>
      </div>

      {streakFreezeOpen && (
        <StreakFreezeModal
          onActivate={saveStreakFreeze}
          onClose={() => setStreakFreezeOpen(false)}
          guardianEnabled={profile.streak_guardian_enabled}
          userId={currentUser?.id}
          onGuardianChange={(enabled) => setProfile({ streak_guardian_enabled: enabled })}
        />
      )}

      <div className="settings-separator" />

      <div className="settings-row">
        <div className="settings-row-label-group">
          <span className={`settings-row-label ${isOffline ? 'is-disabled' : ''}`}>Music Provider</span>
          <span className={`settings-row-sublabel ${isOffline ? 'is-disabled' : ''}`}>Lets you add homescreen shortcuts to your favorite playlists or podcasts</span>
        </div>
        <MusicProviderPicker value={musicProvider} onChange={onChangeMusicProvider} disabled={isOffline} />
      </div>

      <div className="settings-separator" />

      <SettingsAbout version={version} reportBugUrl={reportBugUrl} />
    </div>
  )
}

export default SettingsPage
