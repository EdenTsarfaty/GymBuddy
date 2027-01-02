// A day's history kept the exercises that were replaced or removed on that same
// day, next to the ones that took their place. It also kept exercises of other
// days that were checked off by mistake and then unchecked. Both only ever show
// as "Not completed". Newer code no longer leaves them (src/workoutHistory.js).
module.exports.up = (db) => {
  const replaced = db.prepare(`
    WITH removed AS (
      SELECT history.id, history.user_id, history.real_date
      FROM workout_history AS history
      JOIN exercises ON exercises.id = history.exercise_id
      WHERE history.completed_at IS NULL
        AND exercises.deleted_at IS NOT NULL
        AND date(exercises.deleted_at / 1000, 'unixepoch', 'localtime') <= history.real_date
    )
    DELETE FROM workout_history
    WHERE id IN (SELECT id FROM removed)
      -- A date keeps its exercises if nothing took their place.
      AND EXISTS (
        SELECT 1 FROM workout_history AS other
        WHERE other.user_id = workout_history.user_id
          AND other.real_date = workout_history.real_date
          AND other.id NOT IN (SELECT id FROM removed)
      )
  `).run().changes

  const unchecked = db.prepare(`
    DELETE FROM workout_history
    WHERE completed_at IS NULL
      AND day != CASE strftime('%w', real_date)
        WHEN '0' THEN 'Sunday' WHEN '1' THEN 'Monday' WHEN '2' THEN 'Tuesday' WHEN '3' THEN 'Wednesday'
        WHEN '4' THEN 'Thursday' WHEN '5' THEN 'Friday' ELSE 'Saturday' END
  `).run().changes

  return `${replaced} replaced and ${unchecked} unchecked exercises removed from the history`
}
