import DumbbellIcon from './icons/DumbbellIcon'
import { cardioIconFor } from './icons/cardioIcons'

// Keyed by the colours buildWorkoutIndicators (App.jsx) gives each date.
const STATE_LABEL = {
  green: 'completed',
  turquoise: 'cardio completed',
  orange: 'missed, can still be done',
  red: 'missed',
  purple: 'protected by Streak Freeze',
}

function dayLabel({ day, isToday, hasWorkout, isDoneLater, state }) {
  const stateLabel = isDoneLater ? 'done on a later day' : STATE_LABEL[state]
  return [day, isToday && 'today', !hasWorkout && 'rest day', stateLabel].filter(Boolean).join(', ')
}

// This week's days on the homescreen. `selected` is null while a day from
// another week is open.
function WeekRow({ days, selected, onSelect }) {
  return (
    <nav className="week-row" aria-label="Week">
      {days.map((item) => {
        const { day, isToday, hasWorkout, isDoneLater, cardioType, state } = item
        // A workout done late has its icon on the day it was done instead.
        const showIcon = hasWorkout && !isDoneLater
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
    </nav>
  )
}

export default WeekRow
