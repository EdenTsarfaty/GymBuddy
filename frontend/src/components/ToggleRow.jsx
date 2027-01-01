import CheckIcon from './icons/CheckIcon'
import XIcon from './icons/XIcon'

// A label with an on/off switch, for the Regenerate windows.
function ToggleRow({ label, isOn, onChange }) {
  return (
    <div className="regen-row">
      <span className="regen-label">{label}</span>
      <button
        type="button"
        className="theme-toggle-pill beginner-toggle-pill"
        role="switch"
        aria-label={label}
        aria-checked={isOn}
        data-on={String(isOn)}
        onClick={() => onChange(!isOn)}
      >
        <div className="theme-toggle-thumb" style={{ transform: `translateX(${isOn ? 100 : 0}%)` }} />
        <span className={`theme-toggle-option ${!isOn ? 'is-active' : ''}`}>
          <XIcon size={14} />
        </span>
        <span className={`theme-toggle-option ${isOn ? 'is-active' : ''}`}>
          <CheckIcon size={14} />
        </span>
      </button>
    </div>
  )
}

export default ToggleRow
