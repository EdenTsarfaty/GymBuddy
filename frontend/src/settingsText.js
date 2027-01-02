export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function formatFreezeDate(iso) {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

// Minutes as "45m" or "1h 30m".
export function formatDelay(minutes) {
  return [
    minutes >= 60 && `${Math.floor(minutes / 60)}h`,
    minutes % 60 > 0 && `${minutes % 60}m`,
  ].filter(Boolean).join(' ')
}

export function planSummary(dayCount) {
  if (dayCount === 0) return 'No workouts yet'
  return `${dayCount} ${dayCount === 1 ? 'day' : 'days'} a week`
}

// What's on, such as "Workout days at 08:00. Protein 1h after a workout".
export function reminderSummary(profile) {
  const parts = []
  if (profile.workout_reminder) parts.push(`Workout days at ${profile.workout_reminder_time || '08:00'}`)
  if (profile.protein_reminder && profile.protein_reminder_mode === 'schedule') {
    const days = profile.protein_reminder_days || WEEKDAYS
    const when = days.length === WEEKDAYS.length ? 'every day' : days.map((day) => day.slice(0, 3)).join(', ')
    parts.push(`Protein ${when} at ${profile.protein_reminder_time || '12:00'}`)
  } else if (profile.protein_reminder) {
    parts.push(`Protein ${formatDelay(profile.protein_reminder_delay_minutes || 60)} after a workout`)
  }
  return parts.join('. ') || 'Off'
}

export function todayISODate() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const count = (number, one, many) => number > 0 && `${number} ${number === 1 ? one : many}`

// The plan's days as { day, title, details }, such as "1 warm-up, 4 exercises,
// 3 stretches". `cardioNames` and `cardioMinutes` are maps by day.
export function describePlan({ exercises, titles, cardioNames, cardioMinutes }) {
  return WEEKDAYS.map((day) => {
    const categories = exercises.filter((item) => item.day === day).map((item) => item.category)
    const warmUps = categories.filter((category) => category === 'warm_up').length
    const stretches = categories.filter((category) => category === 'stretch').length
    const cardio = cardioNames.get(day)
    const title = titles.get(day) || cardio || 'Workout'
    const details = [
      cardio !== title && cardio,
      cardio && cardioMinutes.get(day) > 0 && `${cardioMinutes.get(day)} minutes`,
      count(warmUps, 'warm-up', 'warm-ups'),
      count(categories.length - warmUps - stretches, 'exercise', 'exercises'),
      count(stretches, 'stretch', 'stretches'),
    ].filter(Boolean).join(', ')
    return { day, title, details, isEmpty: categories.length === 0 && !cardio }
  }).filter((day) => !day.isEmpty)
}
