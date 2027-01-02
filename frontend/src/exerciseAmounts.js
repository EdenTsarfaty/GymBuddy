import { formatDuration } from './formatDuration'

// How much of an exercise to do, as short texts like "3 × 10" and "35 kg".
export function exerciseAmounts({ sets, reps, weight, duration }) {
  const perSet = duration != null ? formatDuration(duration) : reps > 0 ? reps : null
  return [
    sets > 0 && perSet != null ? `${sets} × ${perSet}` : perSet,
    duration == null && weight != null ? `${Math.round(weight)} kg` : null,
  ].filter((text) => text != null)
}
