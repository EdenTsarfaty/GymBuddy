import { useEffect, useRef, useState } from 'react'
import ChevronLeftIcon from './icons/ChevronLeftIcon'

const MUSIC_PROVIDERS = [
  { id: 'none', name: 'None' },
  { id: 'spotify', name: 'Spotify' },
]

// Same dropdown shape/behavior as UserCard's Switch user (open state, click-outside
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
  )
}

export default MusicProviderPicker
