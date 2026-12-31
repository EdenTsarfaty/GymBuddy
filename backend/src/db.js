const { DatabaseSync } = require('node:sqlite')
const fs = require('node:fs')
const path = require('node:path')

const DATA_DIR = path.join(__dirname, '..', 'data')
// Another file only while a backup is being prepared for a restore (backup.js).
const DB_PATH = process.env.GYMBUDDY_DB_PATH || path.join(DATA_DIR, 'gymbuddy.db')
const EXERCISE_PHOTOS_DIR = path.join(DATA_DIR, 'exercise-photos')

fs.mkdirSync(DATA_DIR, { recursive: true })
fs.mkdirSync(EXERCISE_PHOTOS_DIR, { recursive: true })

// The timeout is for a restore, which writes to this file from its own
// connection: queries wait for it instead of failing.
const db = new DatabaseSync(DB_PATH, { timeout: 5000 })

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id   INTEGER PRIMARY KEY,
    name TEXT NOT NULL
  )
`)
// Only for a brand new database: otherwise a removed user would be back after
// the next restart.
const isNewDatabase = !db.prepare('SELECT 1 FROM users LIMIT 1').get()
if (isNewDatabase) {
  db.prepare('INSERT INTO users (id, name) VALUES (1, ?)').run('Eden')
  db.prepare('INSERT INTO users (id, name) VALUES (2, ?)').run('Ilya')
}

// Migration 001 splits this table in two (see migrations/001-saved-exercises.js).
// Everything here that sets up its original columns must only run before that,
// or it would add the moved columns back.
const beforeSavedExercises = db.prepare('PRAGMA user_version').get().user_version < 1

if (beforeSavedExercises) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS exercises (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL DEFAULT 1,
      name        TEXT NOT NULL,
      day         TEXT NOT NULL,
      sets        INTEGER,
      reps        INTEGER,
      weight      REAL,
      duration    INTEGER,
      description TEXT,
      bullets     TEXT,
      video_id    TEXT,
      category    TEXT
    )
  `)
  try { db.exec('ALTER TABLE exercises ADD COLUMN reps INTEGER') } catch {}
  try { db.exec('ALTER TABLE exercises ADD COLUMN adjustments TEXT') } catch {}
  // Either our own generated filename (an uploaded photo, re-encoded and stored
  // under EXERCISE_PHOTOS_DIR, served via /api/exercise-photos/:filename) or a
  // validated https:// URL rendered directly by the client — never both, never
  // fetched server-side. See streakGuardian.js-adjacent design notes in memory
  // for why the two cases share one column (their value shapes never collide).
  try { db.exec('ALTER TABLE exercises ADD COLUMN photo TEXT') } catch {}
  // Explicit position within a (user_id, day) group — lets manual reordering
  // (Edit Plan's drag handle) persist independently of insertion/id order,
  // which the app previously relied on implicitly. Backfilled once below from
  // existing id order so pre-existing rows keep their current on-screen order.
  try { db.exec('ALTER TABLE exercises ADD COLUMN sort_order INTEGER') } catch {}
  // Soft-delete marker (epoch ms, NULL = active) — deleting an exercise flips
  // this instead of removing the row, so Edit Plan's Undo can restore it
  // exactly (same id, same chat history, same photo file) rather than
  // recreating a lookalike. A background sweep (see exerciseSweep.js)
  // hard-deletes rows past a short grace period once nothing can undo them
  // any more; every read that lists/looks up exercises must exclude rows
  // where this is set.
  try { db.exec('ALTER TABLE exercises ADD COLUMN deleted_at INTEGER') } catch {}
  // JSON array of muscle-highlighter slugs (see MUSCLE_GROUPS in openai.js) —
  // null for exercises created before this existed or entered manually.
  try { db.exec('ALTER TABLE exercises ADD COLUMN muscles TEXT') } catch {}
  {
    const needsBackfill = db.prepare('SELECT COUNT(*) AS c FROM exercises WHERE sort_order IS NULL').get().c
    if (needsBackfill > 0) {
      const rows = db.prepare('SELECT id, user_id, day FROM exercises WHERE sort_order IS NULL ORDER BY user_id, day, id').all()
      const setSortOrder = db.prepare('UPDATE exercises SET sort_order = ? WHERE id = ?')
      const nextIndex = new Map()
      for (const row of rows) {
        const key = `${row.user_id}|${row.day}`
        const index = (nextIndex.get(key) ?? -1) + 1
        nextIndex.set(key, index)
        setSortOrder.run(index, row.id)
      }
    }
  }
}

// Photo files marked for deferred cleanup instead of deleted on the spot —
// same reasoning as exercises' deleted_at: replacing/clearing a photo used
// to unlink the old file immediately, which made Undo unable to point back
// at it. Now the old file just gets listed here with a timestamp; a
// background sweep (see photoSweep.js) actually removes it once its grace
// period has passed and nothing can undo that far back any more.
db.exec(`
  CREATE TABLE IF NOT EXISTS orphaned_photos (
    filename    TEXT PRIMARY KEY,
    orphaned_at INTEGER NOT NULL
  )
`)

db.exec(`
  CREATE TABLE IF NOT EXISTS user_profile (
    id           INTEGER PRIMARY KEY,
    age          INTEGER,
    height       REAL,
    weight       REAL,
    goals        TEXT,
    beginner_mode INTEGER DEFAULT 0
  )
`)

db.prepare('INSERT OR IGNORE INTO user_profile (id) SELECT id FROM users').run()

db.exec(`
  CREATE TABLE IF NOT EXISTS day_plans (
    user_id INTEGER NOT NULL,
    day     TEXT NOT NULL,
    title   TEXT NOT NULL,
    PRIMARY KEY (user_id, day)
  )
`)
// NULL = not a cardio day; any other value is both the flag and the type at
// once (see CARDIO_TYPES in server.js) — a cardio day has no separate
// boolean column, since "is it cardio" and "what kind" are never
// independently true/false, only "not cardio" or "cardio of type X".
try { db.exec('ALTER TABLE day_plans ADD COLUMN cardio_type TEXT') } catch {}
// Optional target length of the day's session, in whole minutes — NULL means
// none set. Deliberately not tied to cardio: gym days can use it later, and
// nothing in the schema makes it required (the cardio UI just nudges toward it).
// An earlier, never-committed attempt at this used a `cardio_duration` column;
// a local DB that ran it may still carry that orphan column, which is unused.
try { db.exec('ALTER TABLE day_plans ADD COLUMN planned_duration INTEGER') } catch {}

if (beforeSavedExercises) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      exercise_id INTEGER NOT NULL,
      role        TEXT NOT NULL,
      text        TEXT NOT NULL,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `)
  db.exec('CREATE INDEX IF NOT EXISTS idx_chat_messages_exercise ON chat_messages(exercise_id)')
  try { db.exec('ALTER TABLE chat_messages ADD COLUMN proposals TEXT') } catch {}
  try { db.exec('ALTER TABLE chat_messages ADD COLUMN token_count INTEGER') } catch {}
}

db.exec(`
  CREATE TABLE IF NOT EXISTS workout_log (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id        INTEGER NOT NULL,
    scheduled_date TEXT NOT NULL,
    performed_date TEXT,
    UNIQUE(user_id, scheduled_date)
  )
`)
// Set once, the moment this row is first evaluated while within the live
// [streak_freeze_from, streak_freeze_until] window on user_profile (see
// recomputeStreak in streak.js) — same durability pattern performed_date
// already has: once set, a row keeps it regardless of what user_profile's
// freeze fields become later (they get overwritten on every reactivation,
// so reading them live at display time would silently un-protect a date
// that was genuinely frozen under an earlier window). No retroactive
// backfill for freezes that predate this column — it only ever gets set
// going forward.
try { db.exec('ALTER TABLE workout_log ADD COLUMN frozen INTEGER DEFAULT 0') } catch {}
// Snapshot of day_plans.cardio_type as of the moment this row was scheduled
// — same reasoning as `frozen` just above: day_plans only reflects the
// *current* state of a weekday, so the Month view reading it live would
// mislabel a past date the moment someone later changes or clears that
// day's cardio type. NULL here means "not a cardio day" (or predates this
// column), same convention as day_plans.cardio_type itself.
try { db.exec('ALTER TABLE workout_log ADD COLUMN cardio_type TEXT') } catch {}
// Whether the cardio entry itself has been checked off for this date —
// independent of performed_date, which only flips once the whole day
// (cardio plus any stretches) is done. This is what lets the homescreen's
// cardio pill survive a reload the way per-exercise completion does.
try { db.exec('ALTER TABLE workout_log ADD COLUMN cardio_done INTEGER DEFAULT 0') } catch {}
// The actual session behind a workout day — all NULL when it was just checked
// off with no details. Not cardio-specific on purpose: gym days can log the
// same thing later. Today it's written together with cardio_done (one row,
// one write) and cleared together with it. started_at/ended_at are UTC ISO
// strings; utc_offset_min is the phone's offset at the start (minutes east of
// UTC) so the local wall-clock time can be rebuilt later; duration_sec is the
// *active* time (excludes pauses), so ended_at - started_at can be longer.
try { db.exec('ALTER TABLE workout_log ADD COLUMN workout_started_at TEXT') } catch {}
try { db.exec('ALTER TABLE workout_log ADD COLUMN workout_ended_at TEXT') } catch {}
try { db.exec('ALTER TABLE workout_log ADD COLUMN workout_utc_offset_min INTEGER') } catch {}
try { db.exec('ALTER TABLE workout_log ADD COLUMN workout_duration_sec INTEGER') } catch {}

// One row per exercise scheduled on a given real date — a frozen snapshot of
// its collapsed-card fields (title + basic stats), independent of the
// day-level workout_log/streak bookkeeping above. `completed_at` is NULL
// until the exercise is actually completed, so a missed day still shows its
// full roster as uncompleted, not just silence. Rows for a real date that's
// already in the past are never edited again once completed (or once that
// date has passed) — see workoutHistory.js. `day` is the exercise's own
// plan-day at the time its row was created (used later to detect drift —
// e.g. the exercise moved to a different day since); `real_date` is always
// the literal calendar date, not whatever date it was originally scheduled
// for (a late catch-up logs under the day it was actually done).
db.exec(`
  CREATE TABLE IF NOT EXISTS workout_history (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL,
    day          TEXT NOT NULL,
    real_date    TEXT NOT NULL,
    exercise_id  INTEGER,
    name         TEXT NOT NULL,
    sets         INTEGER,
    reps         INTEGER,
    weight       REAL,
    duration     INTEGER,
    completed_at TEXT,
    UNIQUE(user_id, exercise_id, real_date)
  )
`)
db.exec('CREATE INDEX IF NOT EXISTS idx_workout_history_date ON workout_history(user_id, real_date)')
// Cursor for the roster backfill (see workoutHistory.js's syncRoster) — same
// "no retroactive history before this ever ran" boundary as streak.js's
// syncScheduledWorkouts.
try { db.exec('ALTER TABLE user_profile ADD COLUMN history_synced_until TEXT') } catch {}

try { db.exec('ALTER TABLE user_profile ADD COLUMN current_streak INTEGER DEFAULT 0') } catch {}
try { db.exec('ALTER TABLE user_profile ADD COLUMN longest_streak INTEGER DEFAULT 0') } catch {}
try { db.exec('ALTER TABLE user_profile ADD COLUMN workout_reminder INTEGER DEFAULT 0') } catch {}
try { db.exec('ALTER TABLE user_profile ADD COLUMN protein_reminder INTEGER DEFAULT 0') } catch {}
try { db.exec('ALTER TABLE user_profile ADD COLUMN last_workout_reminder_date TEXT') } catch {}
try { db.exec("ALTER TABLE user_profile ADD COLUMN workout_reminder_time TEXT DEFAULT '08:00'") } catch {}
try { db.exec('ALTER TABLE user_profile ADD COLUMN protein_reminder_delay_minutes INTEGER DEFAULT 60') } catch {}
try { db.exec('ALTER TABLE user_profile ADD COLUMN protein_reminder_pending_at TEXT') } catch {}
try { db.exec('ALTER TABLE user_profile ADD COLUMN streak_freeze_until TEXT') } catch {}
// Date the freeze was actually activated — protection only covers
// [streak_freeze_from, streak_freeze_until], not every missed day up
// through `until` regardless of when the freeze was turned on.
try { db.exec('ALTER TABLE user_profile ADD COLUMN streak_freeze_from TEXT') } catch {}
try { db.exec('ALTER TABLE user_profile ADD COLUMN streak_guardian_hash TEXT') } catch {}
try { db.exec('ALTER TABLE user_profile ADD COLUMN streak_guardian_salt TEXT') } catch {}
try { db.exec('ALTER TABLE user_profile ADD COLUMN sex TEXT') } catch {}
try { db.exec('ALTER TABLE user_profile ADD COLUMN medical_notes TEXT') } catch {}

db.exec(`
  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id  INTEGER NOT NULL,
    endpoint TEXT NOT NULL,
    keys     TEXT NOT NULL,
    UNIQUE(user_id, endpoint)
  )
`)

// One row per filled slot in the home header's music-provider grid (6 slots,
// indices 0-5) — an empty slot just has no row. `provider`/`type` are plain
// text rather than enums so a future non-Spotify provider or content type
// doesn't need a migration.
db.exec(`
  CREATE TABLE IF NOT EXISTS music_links (
    user_id       INTEGER NOT NULL,
    slot_index    INTEGER NOT NULL,
    provider      TEXT NOT NULL,
    url           TEXT NOT NULL,
    type          TEXT,
    title         TEXT,
    thumbnail_url TEXT,
    PRIMARY KEY (user_id, slot_index)
  )
`)


const seedUser = (userId, exercises) => {
  if (!beforeSavedExercises) return
  const count = db.prepare('SELECT COUNT(*) AS count FROM exercises WHERE user_id = ?').get(userId).count
  if (count > 0) return
  const insert = db.prepare(
    'INSERT INTO exercises (user_id, name, day, sets, reps, weight, duration, description, bullets, category, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
  const nextIndex = new Map()
  for (const ex of exercises) {
    const index = (nextIndex.get(ex.day) ?? -1) + 1
    nextIndex.set(ex.day, index)
    insert.run(userId, ex.name, ex.day, ex.sets ?? null, ex.reps ?? null, ex.weight ?? null, ex.duration ?? null, ex.description, JSON.stringify(ex.bullets), ex.category ?? null, index)
  }
}

seedUser(1, [
  {
    name: 'Treadmill Jog', day: 'Monday', sets: null, reps: null, weight: null, duration: 600, category: 'warm_up',
    description: 'A light cardio warm-up that raises your heart rate and loosens the legs before lifting.',
    bullets: ['Start at a comfortable walking pace', 'Increase to a light jog after 1–2 minutes', 'Keep shoulders relaxed and arms loose'],
  },
  {
    name: 'Squat', day: 'Monday', sets: 3, reps: 10, weight: 60, duration: null, category: 'free_weight',
    description: 'A compound lower-body lift that builds strength through the quads, glutes, and core.',
    bullets: ['Feet shoulder-width apart', 'Keep chest up', 'Drive through your heels'],
  },
  {
    name: 'Bench Press', day: 'Monday', sets: 4, reps: 8, weight: 40, duration: null, category: 'free_weight',
    description: 'A pressing movement that targets the chest, shoulders, and triceps.',
    bullets: ['Shoulder blades retracted', 'Bar path over the chest', 'Control the descent'],
  },
  {
    name: 'Leg Press', day: 'Monday', sets: 3, reps: 12, weight: 80, duration: null, category: 'machine',
    description: 'A machine-based lower body press targeting the quads, glutes, and hamstrings with less spinal load than squats.',
    bullets: ['Feet shoulder-width on the platform', 'Lower until knees reach 90°', 'Push through the full foot, avoid locking knees'],
  },
  {
    name: 'Hip Flexor Stretch', day: 'Monday', sets: null, reps: null, weight: null, duration: 30, category: 'stretch',
    description: 'A static stretch that opens the hip flexors and reduces tightness from sitting or heavy leg days.',
    bullets: ['Kneel on one knee, other foot forward', 'Shift hips forward until you feel a pull in the front hip', 'Hold 20–30 seconds each side'],
  },
])

// After the schema above, and before any other module prepares statements.
require('./migrate').runMigrations(db, { backupDir: path.join(path.dirname(DB_PATH), 'backups') })

module.exports = db
