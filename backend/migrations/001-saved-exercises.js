// One shared copy of an exercise across days. The details move from the
// per-day `exercises` rows into `saved_exercises` (one per user and name), and
// each `exercises` row becomes a card that places a saved exercise on a day.
// Card ids don't change, so workout_history keeps pointing at the right card.

// Copied from src/savedExercises.js on purpose: a migration must keep doing
// the same thing even if the app's own matching rule changes later.
function nameKey(name) {
  const words = name.normalize('NFKC').toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu)
  return words ? words.sort().join(' ') : name.trim().toLowerCase()
}

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

// Where the days disagreed, the day whose version is kept. Anything not
// listed keeps the first day of the week it appears on.
const PREFERRED_DAY = {
  1: {
    [nameKey('Machine Shoulder Press')]: 'Monday',
    [nameKey('Seated Leg Curl')]: 'Saturday',
  },
}

const isEmptyList = (json) => !json || json === '[]'

module.exports.up = (db) => {
  db.exec(`
    CREATE TABLE saved_exercises (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL,
      name        TEXT NOT NULL,
      name_key    TEXT NOT NULL,
      sets        INTEGER,
      reps        INTEGER,
      weight      REAL,
      duration    INTEGER,
      description TEXT,
      bullets     TEXT,
      video_id    TEXT,
      category    TEXT,
      adjustments TEXT,
      photo       TEXT,
      muscles     TEXT,
      UNIQUE(user_id, name_key)
    );
    ALTER TABLE exercises ADD COLUMN saved_id INTEGER;
  `)

  const groups = new Map()
  for (const card of db.prepare('SELECT * FROM exercises ORDER BY id').all()) {
    const key = nameKey(card.name)
    const groupKey = `${card.user_id}|${key}`
    if (!groups.has(groupKey)) groups.set(groupKey, { userId: card.user_id, key, cards: [] })
    groups.get(groupKey).cards.push(card)
  }

  const insertSaved = db.prepare(
    `INSERT INTO saved_exercises (user_id, name, name_key, sets, reps, weight, duration, description, bullets, video_id, category, adjustments, photo, muscles)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const linkCard = db.prepare('UPDATE exercises SET saved_id = ? WHERE id = ?')

  for (const { userId, key, cards } of groups.values()) {
    const preferredDay = PREFERRED_DAY[userId]?.[key]
    // Cards still in the plan before deleted ones, then the preferred day,
    // then week order.
    const rank = (card) => [card.deleted_at ? 1 : 0, card.day === preferredDay ? 0 : 1, WEEK.indexOf(card.day), card.id]
    cards.sort((a, b) => {
      const [ra, rb] = [rank(a), rank(b)]
      const i = ra.findIndex((value, index) => value !== rb[index])
      return i === -1 ? 0 : ra[i] - rb[i]
    })

    const kept = cards[0]
    // What the kept version never had filled in comes from the other days.
    const photo = cards.find((card) => card.photo)?.photo ?? null
    const videoId = cards.find((card) => card.video_id)?.video_id ?? null
    const adjustments = cards.find((card) => !isEmptyList(card.adjustments))?.adjustments ?? '[]'
    const muscles = cards.find((card) => !isEmptyList(card.muscles))?.muscles ?? '[]'

    const savedId = insertSaved.run(
      userId, kept.name, key, kept.sets, kept.reps, kept.weight, kept.duration, kept.description,
      kept.bullets ?? '[]', videoId, kept.category, adjustments, photo, muscles,
    ).lastInsertRowid
    for (const card of cards) linkCard.run(savedId, card.id)
  }

  // Chats follow their exercise. Messages of exercises that no longer exist
  // can't be opened from anywhere, and their old ids could now match an
  // unrelated saved exercise.
  const orphaned = db.prepare('DELETE FROM chat_messages WHERE exercise_id NOT IN (SELECT id FROM exercises)').run().changes
  db.exec(`
    DROP INDEX IF EXISTS idx_chat_messages_exercise;
    ALTER TABLE chat_messages RENAME COLUMN exercise_id TO saved_exercise_id;
    UPDATE chat_messages SET saved_exercise_id = (SELECT saved_id FROM exercises WHERE id = chat_messages.saved_exercise_id);
    CREATE INDEX idx_chat_messages_saved_exercise ON chat_messages(saved_exercise_id);
  `)
  // Each joined chat opened with its own greeting; one is enough.
  const seenGreeting = new Set()
  const deleteMessage = db.prepare('DELETE FROM chat_messages WHERE id = ?')
  for (const row of db.prepare(
    `SELECT id, saved_exercise_id FROM chat_messages
     WHERE role = 'assistant' AND text LIKE 'Ask me anything about %'
     ORDER BY datetime(created_at), id`,
  ).all()) {
    if (seenGreeting.has(row.saved_exercise_id)) deleteMessage.run(row.id)
    seenGreeting.add(row.saved_exercise_id)
  }

  // Dropping columns (not rebuilding the table) keeps its id counter, so an id
  // that workout_history remembers is never handed to a new card.
  for (const column of ['name', 'sets', 'reps', 'weight', 'duration', 'description', 'bullets', 'video_id', 'category', 'adjustments', 'photo', 'muscles']) {
    db.exec(`ALTER TABLE exercises DROP COLUMN ${column}`)
  }
  db.exec(`
    CREATE INDEX idx_exercises_saved ON exercises(saved_id);
    CREATE VIEW exercise_cards AS
      SELECT c.id, c.user_id, c.day, c.sort_order, c.deleted_at, c.saved_id,
             s.name, s.sets, s.reps, s.weight, s.duration, s.description, s.bullets,
             s.video_id, s.category, s.adjustments, s.photo, s.muscles
      FROM exercises c JOIN saved_exercises s ON s.id = c.saved_id;
  `)

  const cardCount = db.prepare('SELECT COUNT(*) AS c FROM exercises').get().c
  return `${cardCount} cards now share ${groups.size} saved exercises, ${orphaned} chat messages of deleted exercises removed`
}
