import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatFreezeDate, planSummary, reminderSummary } from '../settingsText'
import { useProfile } from '../useProfile'
import { useProfileSaves } from '../useProfileSaves'
import CloudIcon from './icons/CloudIcon'
import SettingsAbout from './SettingsAbout'
import { FreezeSection, LookSection, PlanSection, ProfileSection, RemindersSection } from './SettingsSections'
import UserCard from './UserCard'
import './SettingsWide.css'

function UnsavedNotesModal({ onSave, onDiscard, onClose }) {
  const [isSaving, setIsSaving] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  async function handleSave() {
    setIsSaving(true)
    setHasFailed(false)
    if (await onSave()) return
    setIsSaving(false)
    setHasFailed(true)
  }

  return createPortal(
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal-wrap" onMouseDown={(e) => e.stopPropagation()}>
        <button className="modal-close-btn" onClick={onClose} aria-label="Keep editing">✕</button>
        <div className="modal-box settings-unsaved" role="alertdialog" aria-labelledby="settings-unsaved-title">
          <h2 id="settings-unsaved-title">Your medical notes aren't saved</h2>
          {hasFailed && <span className="streak-freeze-error" role="alert">Couldn't save them. Try again.</span>}
          <div className="settings-unsaved-actions">
            <button type="button" className="user-card-btn is-outline" disabled={isSaving} onClick={onDiscard}>Discard</button>
            <button type="button" className="user-card-btn" autoFocus disabled={isSaving} onClick={handleSave}>Save</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

function bodySummary({ age, height, weight }) {
  return [age && `${age} years`, height && `${height} cm`, weight && `${weight} kg`].filter(Boolean).join(', ') || 'Not filled in'
}

const capitalize = (text) => text[0].toUpperCase() + text.slice(1)

// The desktop's settings: a list on the left, and what's picked in it on the
// right. Changes are saved as they're made, except for the medical notes.
//
// `section` is 'profile', 'plan', 'reminders', 'freeze' or 'look'. Before closing
// this page the app calls `guardRef.current(leave)`. If that returns true the
// notes aren't saved yet: the page has to stay, and calls `leave` itself if the
// user still wants to go.
function SettingsWide({
  section, onChangeSection, guardRef, logo, planDays, onEditPlan, onChangeBeginnerMode, onStreakFreezeChange,
  themeMode, onChangeThemeMode, musicProvider, onChangeMusicProvider, version, reportBugUrl,
  isOffline, users, currentUser, onChangeUser, googlePicture, hasLogin, onLogOut,
}) {
  const { profile, isLoading, isLocked, setProfile } = useProfile(currentUser, (loaded) => onChangeBeginnerMode(!!loaded.beginner_mode))
  const { status, save, saveNotes, clearSaved } = useProfileSaves({ userId: currentUser?.id, profile, setProfile })
  // null until they're changed
  const [notesDraft, setNotesDraft] = useState(null)
  // What to do once the question about the unsaved notes is answered.
  const [pendingLeave, setPendingLeave] = useState(null)
  const isLeavingRef = useRef(false)

  const isProfileLocked = isOffline || isLocked
  const savedNotes = profile?.medical_notes || ''
  const notes = notesDraft ?? savedNotes
  const areNotesUnsaved = !!profile && notes !== savedNotes

  // Returns whether `leave` has to wait for an answer.
  function holdFor(leave) {
    // Closing with the Back button doesn't take the focus off a field, and the
    // number fields save when they lose it.
    document.activeElement?.blur()
    if (!areNotesUnsaved || isLeavingRef.current) return false
    setPendingLeave({ leave })
    return true
  }

  useEffect(() => {
    guardRef.current = holdFor
    return () => { guardRef.current = null }
  })

  function leaveNow() {
    isLeavingRef.current = true
    setPendingLeave(null)
    pendingLeave.leave()
  }

  async function saveChange(change) {
    if ('beginner_mode' in change) onChangeBeginnerMode(!!change.beginner_mode)
    const isSaved = await save(change)
    if (isSaved && 'streak_freeze_until' in change) onStreakFreezeChange()
  }

  async function saveNotesDraft() {
    const isSaved = await saveNotes(notes)
    // Anything typed in the meantime stays a draft.
    if (isSaved) setNotesDraft((draft) => (draft === notes ? null : draft))
    return isSaved
  }

  async function retry() {
    if (status.isNotes) saveNotesDraft()
    // The freeze may be what wasn't saved.
    else if (await save({})) onStreakFreezeChange()
  }

  const items = [
    { id: 'profile', title: 'Workout profile', summary: areNotesUnsaved ? 'Notes not saved yet' : profile && bodySummary(profile) },
    { id: 'plan', title: 'Workout plan', summary: planSummary(planDays.length) },
    { id: 'reminders', title: 'Reminders', summary: profile && reminderSummary(profile) },
    {
      id: 'freeze',
      title: 'Streak Freeze',
      summary: profile && (profile.streak_freeze_until ? `Active until ${formatFreezeDate(profile.streak_freeze_until)}` : 'Off'),
      isHighlighted: !!profile?.streak_freeze_until,
    },
    { id: 'look', title: 'Theme and music', summary: `${capitalize(themeMode)}, ${musicProvider === 'none' ? 'no music' : capitalize(musicProvider)}` },
  ]
  const needsProfile = ['profile', 'reminders', 'freeze'].includes(section)
  const sectionProps = { profile, save: saveChange, disabled: isProfileLocked, userId: currentUser?.id }

  return (
    <div className="settings-wide">
      <aside className="settings-side">
        <UserCard
          user={currentUser}
          users={users}
          profile={profile}
          isLoading={isLoading}
          isOffline={isOffline}
          onChangeUser={(user) => { if (!holdFor(() => onChangeUser(user))) onChangeUser(user) }}
          googlePicture={googlePicture}
          hasLogin={hasLogin}
          onLogOut={() => (holdFor(onLogOut) ? false : onLogOut())}
        />
        <nav className="settings-nav" aria-label="Settings">
          {items.map(({ id, title, summary, isHighlighted }) => (
            <button
              key={id}
              type="button"
              className={section === id ? 'is-active' : ''}
              aria-current={section === id ? 'true' : undefined}
              onClick={() => { onChangeSection(id); clearSaved() }}
            >
              <b>{title}</b>
              {/* Keeps its line while loading, so the list doesn't move. */}
              <span className={isHighlighted ? 'is-highlighted' : ''}>{summary || '\u00a0'}</span>
            </button>
          ))}
        </nav>
        <SettingsAbout logo={logo} version={version} reportBugUrl={reportBugUrl} />
      </aside>

      <section className="settings-pane" key={section} aria-labelledby="settings-pane-title">
        <div className="settings-pane-head">
          <h2 id="settings-pane-title">{items.find((item) => item.id === section).title}</h2>
          <span role="status">
            {status?.result === 'saved' && !status.isNotes && <span className="settings-saved"><CloudIcon size={16} />Saved</span>}
            {status?.result === 'failed' && (
              <span className="settings-not-saved">
                Your last change wasn't saved.
                <button type="button" disabled={isProfileLocked} onClick={retry}>Try again</button>
              </span>
            )}
          </span>
          {section === 'plan' && (
            <button
              type="button"
              className="bio-edit-btn regen-settings-btn"
              disabled={isOffline}
              onClick={() => { if (!holdFor(onEditPlan)) onEditPlan() }}
            >
              Edit Plan
            </button>
          )}
        </div>

        {needsProfile && !profile && !isLoading && <p className="settings-pane-intro">Couldn't load your profile.</p>}
        {section === 'profile' && profile && (
          <ProfileSection
            {...sectionProps}
            notes={notes}
            onChangeNotes={setNotesDraft}
            onSaveNotes={saveNotesDraft}
            areNotesUnsaved={areNotesUnsaved}
            areNotesSaved={status?.result === 'saved' && status.isNotes && !areNotesUnsaved}
          />
        )}
        {section === 'plan' && <PlanSection days={planDays} />}
        {section === 'reminders' && profile && <RemindersSection {...sectionProps} />}
        {section === 'freeze' && profile && (
          <FreezeSection {...sectionProps} onGuardianChange={(isEnabled) => setProfile({ streak_guardian_enabled: isEnabled })} />
        )}
        {section === 'look' && (
          <LookSection
            themeMode={themeMode}
            onChangeThemeMode={onChangeThemeMode}
            musicProvider={musicProvider}
            onChangeMusicProvider={onChangeMusicProvider}
            isOffline={isOffline}
          />
        )}
      </section>

      {pendingLeave && (
        <UnsavedNotesModal
          onSave={async () => {
            const isSaved = await saveNotesDraft()
            if (isSaved) leaveNow()
            return isSaved
          }}
          onDiscard={leaveNow}
          onClose={() => setPendingLeave(null)}
        />
      )}
    </div>
  )
}

export default SettingsWide
