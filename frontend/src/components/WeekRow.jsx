import DumbbellIcon from './icons/DumbbellIcon'
import { cardioIconFor } from './icons/cardioIcons'
import MonthIcon from './icons/MonthIcon'

// Keyed by the colours buildWorkoutIndicators (App.jsx) gives each date.
const STATE_LABEL = {
  green: 'completed',
  turquoise: 'cardio completed',
  orange: 'workout moved to a later day',
  red: 'missed',
  purple: 'protected by Streak Freeze',
}

function dayLabel({ day, isToday, hasWorkout, state }) {
  return [day, isToday && 'today', !hasWorkout && 'rest day', STATE_LABEL[state]].filter(Boolean).join(', ')
}

// This week's days on the homescreen. `selected` is null while a day from
// another week is open. On desktop the month opens from here too, with `month`
// as { isOpen, onToggle, panel }.
function WeekRow({ days, selected, onSelect, month }) {
  return (
    <nav className={`week-row ${month ? 'has-month' : ''}`} aria-label="Week">
      {days.map((item) => {
        const { day, isToday, hasWorkout, cardioType, state } = item
        // A late workout has its icon on the day it was done, or on today while
        // it can still be done.
        const showIcon = hasWorkout && state !== 'orange'
        const Icon = cardioType ? cardioIconFor(cardioType) : DumbbellIcon
        return (
          <button
            key={day}
            type="button"
            className={`week-day ${day === selected ? 'is-selected' : ''} ${isToday ? 'is-today' : ''}`}
            aria-pressed={day === selected}
            aria-label={dayLabel(item)}
            onClick={() => onSelect(day)}
          >
            <span>{day.slice(0, 3)}</span>
            <span className={`week-day-mark ${showIcon ? '' : 'is-rest'} ${state ? `is-${state}` : ''}`}>
              {showIcon && <Icon size={20} />}
            </span>
          </button>
        )
      })}
      {month && (
        <div className="month-picker">
          <button
            type="button"
            className={`week-day is-month ${month.isOpen ? 'is-selected' : ''}`}
            aria-haspopup="dialog"
            aria-expanded={month.isOpen}
            onClick={month.onToggle}
          >
            <span>Month</span>
            <span className="week-day-mark"><MonthIcon size={27} /></span>
          </button>
          {month.isOpen && month.panel}
        </div>
      )}
    </nav>
  )
}

export default WeekRow
