import CheckIcon from './icons/CheckIcon'
import XIcon from './icons/XIcon'

function Switch({ label, isOn, onChange, disabled }) {
  return (
    <button
      type="button"
      className="theme-toggle-pill beginner-toggle-pill"
      role="switch"
      aria-label={label}
      aria-checked={isOn}
      data-on={String(isOn)}
      disabled={disabled}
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
  )
}

export default Switch
