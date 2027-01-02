import { useEffect, useRef, useState } from 'react'
import { GOALS } from '../goals'
import { WEEKDAYS, formatDelay, formatFreezeDate, todayISODate } from '../settingsText'
import { usePushStatus } from '../usePushStatus'
import CheckIcon from './icons/CheckIcon'
import CloudIcon from './icons/CloudIcon'
import FemaleIcon from './icons/FemaleIcon'
import MaleIcon from './icons/MaleIcon'
import MonitorIcon from './icons/MonitorIcon'
import MoonIcon from './icons/MoonIcon'
import SunIcon from './icons/SunIcon'
import DateField from './DateField'
import MusicProviderPicker from './MusicProviderPicker'
import PushStatus from './PushStatus'
import StreakGuardianPasswordModal from './StreakGuardianPasswordModal'
import Switch from './Switch'

// What SettingsWide shows on the right, one of these at a time. `save` takes the
// profile fields that changed.

const TIME_SAVE_DELAY_MS = 800
// Up to 3h 45m, like the phone's two lists.
const DELAY_OPTIONS = Array.from({ length: 15 }, (_, i) => (i + 1) * 15)

const SEXES = [
  { id: 'male', label: 'Male', Icon: MaleIcon },
  { id: 'female', label: 'Female', Icon: FemaleIcon },
]
const PROTEIN_MODES = [
  { id: 'after_workout', label: 'After workout' },
  { id: 'schedule', label: 'Schedule' },
]
const THEMES = [
  { id: 'light', label: 'Light', Icon: SunIcon },
  { id: 'dark', label: 'Dark', Icon: MoonIcon },
  { id: 'system', label: 'System', Icon: MonitorIcon },
]

function Choice({ label, value, options, onChange, disabled }) {
  const index = options.findIndex((option) => option.id === value)
  return (
    <div className="theme-toggle-pill settings-choice" style={{ '--count': options.length }} role="radiogroup" aria-label={label}>
      <div className="theme-toggle-thumb" style={{ transform: `translateX(${index * 100}%)` }} />
      {options.map(({ id, label: text, Icon }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={id === value}
          className={`theme-toggle-option ${id === value ? 'is-active' : ''}`}
          disabled={disabled}
          onClick={() => { if (id !== value) onChange(id) }}
        >
          {Icon && <Icon size={14} />}
          {text}
        </button>
      ))}
    </div>
  )
}

function Row({ label, description, children }) {
  return (
    <div className="settings-pane-row">
      <div>
        <div className="settings-pane-label">{label}</div>
        {description && <div className="settings-pane-description">{description}</div>}
      </div>
      {children}
    </div>
  )
}

// Saves on Enter or when leaving the field.
function NumberField({ label, unit, value, onSave, disabled }) {
  // null while it isn't being changed
  const [draft, setDraft] = useState(null)

  function finish() {
    if (draft === null) return
    setDraft(null)
    const next = draft === '' ? null : Number(draft)
    if (!Number.isNaN(next) && next !== (value ?? null)) onSave(next)
  }

  return (
    <label className="settings-number">
      <span className="settings-pane-label">{label}</span>
      <span className="settings-number-box">
        <input
          type="text"
          inputMode="decimal"
          value={draft ?? value ?? ''}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value.replace(',', '.').replace(/[^\d.]/g, ''))}
          onBlur={finish}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        />
        <span>{unit}</span>
      </span>
    </label>
  )
}

// Typing a time changes it several times over, so it's saved after a short wait
// or when leaving the field.
function TimeField({ label, value, onSave, disabled }) {
  const [draft, setDraft] = useState(null)
  const timeoutRef = useRef(null)

  useEffect(() => () => clearTimeout(timeoutRef.current), [])

  function finish(time) {
    clearTimeout(timeoutRef.current)
    setDraft(null)
    if (time && time !== value) onSave(time)
  }

  return (
    <input
      type="time"
      className="settings-input"
      aria-label={label}
      value={draft ?? value}
      disabled={disabled}
      onChange={(e) => {
        const time = e.target.value
        setDraft(time)
        clearTimeout(timeoutRef.current)
        if (time) timeoutRef.current = setTimeout(() => finish(time), TIME_SAVE_DELAY_MS)
      }}
      onBlur={() => { if (draft !== null) finish(draft) }}
    />
  )
}

export function ProfileSection({ profile, save, disabled, notes, onChangeNotes, onSaveNotes, areNotesUnsaved, areNotesSaved }) {
  const { goals } = profile

  function toggleGoal(id) {
    save({ goals: goals.includes(id) ? goals.filter((goal) => goal !== id) : [...goals, id] })
  }

  return (
    <>
      <div className="settings-body-row">
        <div className="settings-number">
          <span className="settings-pane-label">Sex</span>
          <div className="sex-toggle">
            {SEXES.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                className={`sex-toggle-btn ${profile.sex === id ? 'is-selected' : ''}`}
                aria-pressed={profile.sex === id}
                aria-label={label}
                disabled={disabled}
                onClick={() => { if (profile.sex !== id) save({ sex: id }) }}
              >
                <Icon size={22} />
              </button>
            ))}
          </div>
        </div>
        <NumberField label="Age" unit="years" value={profile.age} disabled={disabled} onSave={(age) => save({ age })} />
        <NumberField label="Height" unit="cm" value={profile.height} disabled={disabled} onSave={(height) => save({ height })} />
        <NumberField label="Weight" unit="kg" value={profile.weight} disabled={disabled} onSave={(weight) => save({ weight })} />
      </div>

      <div className="settings-field">
        <div className="settings-pane-label">Goals</div>
        <div className="settings-goals">
          {GOALS.map(({ id, shortLabel }) => {
            const isOn = goals.includes(id)
            return (
              <button
                key={id}
                type="button"
                className={`settings-goal ${isOn ? 'is-on' : ''}`}
                aria-pressed={isOn}
                disabled={disabled}
                onClick={() => toggleGoal(id)}
              >
                {isOn && <CheckIcon size={13} />}
                {shortLabel}
              </button>
            )
          })}
        </div>
      </div>

      <div className="settings-field">
        <div className="settings-notes-head">
          <label className="settings-pane-label" htmlFor="settings-notes">Medical conditions / injuries</label>
          <span role="status">
            {areNotesSaved && <span className="settings-saved"><CloudIcon size={16} />Saved</span>}
          </span>
          <button type="button" className="bio-edit-btn regen-settings-btn" disabled={disabled || !areNotesUnsaved} onClick={onSaveNotes}>
            Save
          </button>
        </div>
        <textarea
          id="settings-notes"
          className="settings-notes-textarea"
          rows={3}
          placeholder="e.g. rotator cuff strain, herniated disc L4-L5…"
          value={notes}
          disabled={disabled}
          onChange={(e) => onChangeNotes(e.target.value)}
        />
      </div>

      <Row label="Beginner mode" description="Lets the AI know you're new to the gym">
        <Switch label="Beginner mode" isOn={!!profile.beginner_mode} disabled={disabled} onChange={(isOn) => save({ beginner_mode: isOn ? 1 : 0 })} />
      </Row>
    </>
  )
}

// `days` come from describePlan in settingsText.js.
export function PlanSection({ days }) {
  if (days.length === 0) return <p className="settings-pane-intro">There are no workouts yet. Press Edit Plan to add some.</p>
  return (
    <ul className="settings-plan">
      {days.map(({ day, title, details }) => (
        <li key={day}>
          <span>{day}</span>
          <span><b>{title}</b>{details && `, ${details}`}</span>
        </li>
      ))}
    </ul>
  )
}

export function RemindersSection({ profile, save, disabled, userId }) {
  const push = usePushStatus(userId)
  // A schedule without days isn't saved: the last saved days stay until one is picked.
  const [hasNoDays, setHasNoDays] = useState(false)
  const days = hasNoDays ? [] : profile.protein_reminder_days || WEEKDAYS
  const isScheduled = profile.protein_reminder_mode === 'schedule'

  function toggle(field, isOn) {
    save({ [field]: isOn ? 1 : 0 })
    if (isOn) push.turnOnIfPossible()
  }

  function setDays(next) {
    setHasNoDays(next.length === 0)
    if (next.length > 0) save({ protein_reminder_days: next })
  }

  function toggleDay(day) {
    setDays(WEEKDAYS.filter((d) => (d === day ? !days.includes(d) : days.includes(d))))
  }

  return (
    <>
      <Row label="Workout day" description="On your workout days, at a time you choose">
        <Switch label="Workout day reminder" isOn={!!profile.workout_reminder} disabled={disabled} onChange={(isOn) => toggle('workout_reminder', isOn)} />
      </Row>
      {!!profile.workout_reminder && (
        <div className="settings-pane-more">
          <span>Send at</span>
          <TimeField label="Workout reminder time" value={profile.workout_reminder_time || '08:00'} disabled={disabled} onSave={(time) => save({ workout_reminder_time: time })} />
        </div>
      )}

      <Row label="Take protein" description="After each workout, or on the days you choose">
        <Switch label="Protein reminder" isOn={!!profile.protein_reminder} disabled={disabled} onChange={(isOn) => toggle('protein_reminder', isOn)} />
      </Row>
      {!!profile.protein_reminder && (
        <div className="settings-pane-more">
          <Choice
            label="When to send it"
            value={isScheduled ? 'schedule' : 'after_workout'}
            options={PROTEIN_MODES}
            disabled={disabled}
            onChange={(mode) => { setHasNoDays(false); save({ protein_reminder_mode: mode }) }}
          />
          {isScheduled ? (
            <div className="settings-schedule">
              <TimeField label="Protein reminder time" value={profile.protein_reminder_time || '12:00'} disabled={disabled} onSave={(time) => save({ protein_reminder_time: time })} />
              <div className="regen-day-group">
                {WEEKDAYS.map((day) => (
                  <button
                    key={day}
                    type="button"
                    className={`regen-day-btn ${days.includes(day) ? 'is-active' : ''}`}
                    aria-pressed={days.includes(day)}
                    aria-label={day}
                    disabled={disabled}
                    onClick={() => toggleDay(day)}
                  >
                    {day.slice(0, 3)}
                  </button>
                ))}
              </div>
              <button type="button" className="reminder-days-shortcut" disabled={disabled || days.length === WEEKDAYS.length} onClick={() => setDays(WEEKDAYS)}>
                All days
              </button>
              <button type="button" className="reminder-days-shortcut" disabled={disabled || days.length === 0} onClick={() => setDays([])}>
                Clear
              </button>
              {hasNoDays && <span className="settings-pick-day" role="status">Pick at least one day to save this.</span>}
            </div>
          ) : (
            <select
              className="settings-input"
              aria-label="Time after the workout"
              value={profile.protein_reminder_delay_minutes || 60}
              disabled={disabled}
              onChange={(e) => save({ protein_reminder_delay_minutes: Number(e.target.value) })}
            >
              {DELAY_OPTIONS.map((minutes) => <option key={minutes} value={minutes}>{formatDelay(minutes)}</option>)}
            </select>
          )}
        </div>
      )}

      <PushStatus {...push} />
    </>
  )
}

export function FreezeSection({ profile, save, disabled, userId, onGuardianChange }) {
  const [date, setDate] = useState('')
  const [isDateMissing, setIsDateMissing] = useState(false)
  // What the guardian's password is being asked for, if it is.
  const [guardianPurpose, setGuardianPurpose] = useState(null)
  const hasGuardian = profile.streak_guardian_enabled

  function activate() {
    if (!date) setIsDateMissing(true)
    else if (hasGuardian) setGuardianPurpose('verify')
    else save({ streak_freeze_until: date })
  }

  return (
    <>
      <p className="settings-pane-intro">Keeps your streak safe while you can't get to the gym: exams, travel, work.</p>
      {profile.streak_freeze_until ? (
        <Row label={`Active until ${formatFreezeDate(profile.streak_freeze_until)}`}>
          <button type="button" className="bio-edit-btn streak-freeze-btn" disabled={disabled} onClick={() => save({ streak_freeze_until: null })}>
            Deactivate
          </button>
        </Row>
      ) : (
        <Row label="Return date">
          <span className="settings-freeze-date">
            <DateField
              label="Return date"
              className={`settings-input ${isDateMissing ? 'is-error' : ''}`}
              min={todayISODate()}
              value={date}
              disabled={disabled}
              onChange={(next) => { setDate(next); setIsDateMissing(false) }}
            />
            <button type="button" className="bio-edit-btn streak-freeze-btn" disabled={disabled} onClick={activate}>Activate</button>
          </span>
        </Row>
      )}
      {isDateMissing && <span className="streak-freeze-error" role="alert">Choose the date you're coming back.</span>}

      <Row label="Streak Guardian" description="A trusted person's password is needed to turn the freeze on">
        <button
          type="button"
          className={`bio-edit-btn streak-freeze-btn ${hasGuardian ? 'is-quiet' : ''}`}
          disabled={disabled}
          onClick={() => setGuardianPurpose(hasGuardian ? 'disable' : 'setup')}
        >
          {hasGuardian ? 'Remove' : 'Set up'}
        </button>
      </Row>

      {guardianPurpose && (
        <StreakGuardianPasswordModal
          purpose={guardianPurpose}
          userId={userId}
          onSuccess={() => {
            if (guardianPurpose === 'verify') save({ streak_freeze_until: date })
            else onGuardianChange(guardianPurpose === 'setup')
          }}
          onClose={() => setGuardianPurpose(null)}
        />
      )}
    </>
  )
}

export function LookSection({ themeMode, onChangeThemeMode, musicProvider, onChangeMusicProvider, isOffline }) {
  return (
    <>
      <Row label="Theme">
        <Choice label="Theme" value={themeMode} options={THEMES} onChange={onChangeThemeMode} />
      </Row>
      <Row label="Music provider" description="Playlist and podcast shortcuts on the homescreen">
        <MusicProviderPicker value={musicProvider} disabled={isOffline} onChange={onChangeMusicProvider} />
      </Row>
    </>
  )
}
