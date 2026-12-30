const db = require('./db')
const exercisePhotos = require('./exercisePhotos')
const photoSweep = require('./photoSweep')
const savedExercises = require('./savedExercises')
const { logInfo } = require('./logger')

// How long a soft-deleted exercise sticks around before it's gone for good.
// Purely a safety margin for the soft-delete/undo mechanism itself (giving a
// bug a beat to surface) — there's no user-facing "restore from trash" UI
// reading from this window, so it doesn't need to be generous.
const GRACE_PERIOD_MS = 2 * 24 * 60 * 60 * 1000

// Permanently removes cards soft-deleted more than GRACE_PERIOD_MS ago — past
// that point nothing (Edit Plan's Undo, a stale open tab) can restore them any
// more. Only the card goes: its photo and chat belong to the saved exercise,
// which stays after leaving the plan (see sweepUnusedExercises). Runs on the same daily tick as the
// backup/wger-sync jobs; cheap to call more often than that.
function sweepDeletedExercises() {
  const cutoff = Date.now() - GRACE_PERIOD_MS
  const { changes } = db.prepare('DELETE FROM exercises WHERE deleted_at IS NOT NULL AND deleted_at < ?').run(cutoff)
  if (changes === 0) return

  logInfo(`Exercise sweep: permanently removed ${changes} soft-deleted exercise${changes === 1 ? '' : 's'}`)
}

// How long a saved exercise is kept once no day uses it.
const UNUSED_PERIOD_MS = 365 * 24 * 60 * 60 * 1000

// Removes saved exercises, with their photo and chat, that haven't been on any
// day for UNUSED_PERIOD_MS. The clock starts at the first daily run that finds
// one unused, and clears as soon as it's on a day again. A soft-deleted card
// still counts as use, so Undo always has an exercise to bring back.
function sweepUnusedExercises() {
  const now = Date.now()
  const removed = savedExercises.transaction(() => {
    const onNoDay = 'NOT EXISTS (SELECT 1 FROM exercises WHERE exercises.saved_id = saved_exercises.id)'
    db.prepare(`UPDATE saved_exercises SET unused_since = NULL WHERE unused_since IS NOT NULL AND NOT (${onNoDay})`).run()
    db.prepare(`UPDATE saved_exercises SET unused_since = ? WHERE unused_since IS NULL AND ${onNoDay}`).run(now)

    const expired = db.prepare('SELECT id, name, photo FROM saved_exercises WHERE unused_since < ?').all(now - UNUSED_PERIOD_MS)
    for (const { id, photo } of expired) {
      if (exercisePhotos.isValidStoredFilename(photo)) photoSweep.markOrphaned(photo)
      db.prepare('DELETE FROM chat_messages WHERE saved_exercise_id = ?').run(id)
      db.prepare('DELETE FROM saved_exercises WHERE id = ?').run(id)
    }
    return expired
  })
  if (removed.length > 0) {
    logInfo(`Exercise sweep: removed after a year unused: ${removed.map(({ name }) => name).join(', ')}`)
  }
}

module.exports = { sweepDeletedExercises, sweepUnusedExercises }
