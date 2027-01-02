import { formatFreezeDate } from '../settingsText'
import MonthIcon from './icons/MonthIcon'

// Keys that leave the field or close the calendar keep working.
const PASSED_KEYS = ['Tab', 'Shift', 'Escape']

function openCalendar(e) {
  // Throws if the browser can't open it from here. A tap then opens it anyway.
  try { e.currentTarget.showPicker() } catch { /* see above */ }
}

// A date shown as dd/mm/yyyy. The browser's own field follows the browser's
// language instead, so it lies invisibly on top, just to open its calendar.
function DateField({ label, value, min, onChange, disabled, className }) {
  return (
    <span className={`date-field ${className}`}>
      <span className={value ? '' : 'is-empty'} aria-hidden="true">{formatFreezeDate(value) || 'dd/mm/yyyy'}</span>
      <MonthIcon size={16} />
      <input
        type="date"
        aria-label={label}
        min={min}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onClick={openCalendar}
        onKeyDown={(e) => {
          // Typing would follow the hidden field's order of day and month.
          if (PASSED_KEYS.includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return
          e.preventDefault()
          if (['Enter', ' ', 'ArrowDown'].includes(e.key)) openCalendar(e)
        }}
      />
    </span>
  )
}

export default DateField
