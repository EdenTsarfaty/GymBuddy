import { useEffect, useRef, useState } from 'react'
import ChevronLeftIcon from './icons/ChevronLeftIcon'
import FemaleIcon from './icons/FemaleIcon'
import FlameIcon from './icons/FlameIcon'
import MaleIcon from './icons/MaleIcon'
import PersonIcon from './icons/PersonIcon'

const SEX_ICONS = { male: MaleIcon, female: FemaleIcon }

// Google's address ends with the size, 96 pixels by default.
const enlargePicture = (url) => url.replace(/=s\d+-c$/, '=s192-c')

function formatMonth(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
}

function SwitchUser({ users, onChangeUser, disabled }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const isOpen = open && !disabled

  useEffect(() => {
    if (!open) return
    function handleClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  return (
    <div className="user-card-switch" ref={ref}>
      <button
        type="button"
        className={`user-card-btn is-outline ${isOpen ? 'is-open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        disabled={disabled}
      >
        Switch user
        <span className={`dropdown-picker-chevron ${isOpen ? 'is-open' : ''}`}>
          <ChevronLeftIcon size={12} />
        </span>
      </button>

      {isOpen && (
        <div className="user-card-menu" role="listbox">
          {users.map((user, i) => (
            <div key={user.id}>
              {i > 0 && <div className="dropdown-picker-separator" />}
              <button
                type="button"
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
  )
}

// `profile` is null when it couldn't be loaded, and `isLoading` is true until
// it's known either way, so another user's details never show under this name.
// Without `onEditProfile` there's no button for it. `onLogOut` may return false
// to stay. With `hasLogin` the user is logged in, so there's nobody to switch to.
function UserCard({ user, users, profile, isLoading, isOffline, onEditProfile, onChangeUser, googlePicture, hasLogin, onLogOut }) {
  const [pictureFailed, setPictureFailed] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  if (!user) return null

  const Picture = SEX_ICONS[profile?.sex] || PersonIcon
  // An older server, or a response cached from one, doesn't send the totals.
  const hasTotals = profile?.workout_count !== undefined
  const otherUsers = users.filter((u) => u.id !== user.id)

  return (
    <section className="user-card" aria-label="User">
      <div className="user-card-main">
        <span className="user-card-picture">
          {googlePicture && !pictureFailed ? (
            <img
              src={enlargePicture(googlePicture)}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setPictureFailed(true)}
            />
          ) : !isLoading && <Picture size={61} />}
        </span>
        <div className="user-card-details">
          <div className="user-card-name">{user.name}</div>
          {hasTotals && (
            <>
              {profile.first_workout_date && (
                <div className="user-card-fact">Member since <b>{formatMonth(profile.first_workout_date)}</b></div>
              )}
              <div className="user-card-fact">
                <FlameIcon size={16} />
                <span>Top streak <b>{profile.longest_streak}</b></span>
              </div>
              <div className="user-card-fact">
                <span><b>{profile.workout_count}</b> {profile.workout_count === 1 ? 'workout' : 'workouts'}</span>
              </div>
            </>
          )}
        </div>
      </div>
      <div className="user-card-actions">
        {onEditProfile && (
          <button type="button" className="user-card-btn" disabled={isOffline} onClick={onEditProfile}>Edit profile</button>
        )}
        {!hasLogin && otherUsers.length > 0 && (
          <SwitchUser users={otherUsers} onChangeUser={onChangeUser} disabled={isOffline} />
        )}
        <button
          type="button"
          className="user-card-btn is-outline"
          disabled={isOffline || loggingOut}
          onClick={async () => {
            setLoggingOut(true)
            if (await onLogOut() === false) setLoggingOut(false)
          }}
        >
          Log out
        </button>
      </div>
    </section>
  )
}

export default UserCard
