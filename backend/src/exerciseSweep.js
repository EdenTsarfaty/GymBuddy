const db = require('./db')
const { logInfo } = require('./logger')

// How long a soft-deleted exercise sticks around before it's gone for good.
// Purely a safety margin for the soft-delete/undo mechanism itself (giving a
// bug a beat to surface) — there's no user-facing "restore from trash" UI
// reading from this window, so it doesn't need to be generous.
const GRACE_PERIOD_MS = 2 * 24 * 60 * 60 * 1000

// Permanently removes cards soft-deleted more than GRACE_PERIOD_MS ago — past
// that point nothing (Edit Plan's Undo, a stale open tab) can restore them any
// more. Only the card goes: its photo and chat belong to the saved exercise,
// which stays after leaving the plan. Runs on the same daily tick as the
// backup/wger-sync jobs; cheap to call more often than that.
function sweepDeletedExercises() {
  const cutoff = Date.now() - GRACE_PERIOD_MS
  const { changes } = db.prepare('DELETE FROM exercises WHERE deleted_at IS NOT NULL AND deleted_at < ?').run(cutoff)
  if (changes === 0) return

  logInfo(`Exercise sweep: permanently removed ${changes} soft-deleted exercise${changes === 1 ? '' : 's'}`)
}

module.exports = { sweepDeletedExercises }
