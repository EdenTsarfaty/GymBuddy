import { useEffect, useRef, useState } from 'react'
import FemaleIcon from './icons/FemaleIcon'
import MaleIcon from './icons/MaleIcon'
import PersonIcon from './icons/PersonIcon'

const SEX_ICONS = { male: MaleIcon, female: FemaleIcon }

// Desktop's top row: who's using the app, and the way out.
function UserMenu({ user, sex, googlePicture, isOffline, onLogOut }) {
  const [open, setOpen] = useState(false)
  const [pictureFailed, setPictureFailed] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    function handleClickOutside(e) {
      if (!ref.current?.contains(e.target)) setOpen(false)
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  if (!user) return null
  const Picture = SEX_ICONS[sex] || PersonIcon

  return (
    <div className="user-menu" ref={ref}>
      <button
        type="button"
        className="user-menu-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="user-card-picture">
          {googlePicture && !pictureFailed ? (
            <img src={googlePicture} alt="" referrerPolicy="no-referrer" onError={() => setPictureFailed(true)} />
          ) : <Picture size={29} />}
        </span>
        <span className="user-menu-name">{user.name}</span>
      </button>
      {open && (
        <div className="user-menu-panel" role="menu">
          <button type="button" role="menuitem" disabled={isOffline} onClick={() => { setOpen(false); onLogOut() }}>
            Log out
          </button>
        </div>
      )}
    </div>
  )
}

export default UserMenu
