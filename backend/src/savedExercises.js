const db = require('./db')

// A saved exercise holds everything about an exercise except where it sits in
// the week: one per user and name, shared by every day that uses it. A card (a
// row in `exercises`) places a saved exercise on a day. The `exercise_cards`
// view joins the two back into the flat row the API returns, so read cards
// from the view and write through the functions here.

const JSON_FIELDS = ['bullets', 'adjustments', 'muscles']
const FIELDS = ['sets', 'reps', 'weight', 'duration', 'description', 'video_id', 'category', 'photo', ...JSON_FIELDS]

class NameTakenError extends Error {
  constructor(name) {
    super(`Another exercise is already called “${name}”.`)
  }
}

// Two names are the same exercise when they match apart from case,
// punctuation and word order ("Machine Chest Press", "chest-press machine").
// Kept in sync by hand with nameKey in frontend/src/sharedExercise.js.
function nameKey(name) {
  const words = name.normalize('NFKC').toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu)
  return words ? words.sort().join(' ') : name.trim().toLowerCase()
}

function toColumn(field, value) {
  return JSON_FIELDS.includes(field) ? JSON.stringify(value || []) : value ?? null
}

function findByName(userId, name) {
  return db.prepare('SELECT * FROM saved_exercises WHERE user_id = ? AND name_key = ?').get(userId, nameKey(name))
}

function list(userId) {
  return db.prepare(
    'SELECT id, name, sets, reps, weight, duration, category FROM saved_exercises WHERE user_id = ? ORDER BY name',
  ).all(userId)
}

function listNames(userId) {
  return list(userId).map((row) => row.name)
}

// Drops names that repeat an earlier one in the list.
function uniqueNames(names) {
  const seen = new Set()
  return names.filter((name) => {
    const key = nameKey(name)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

// Writes only the fields present in `fields`. Throws NameTakenError when
// renaming to a name another saved exercise already has.
function update(savedId, fields) {
  const columns = FIELDS.filter((field) => fields[field] !== undefined)
  const values = columns.map((field) => toColumn(field, fields[field]))
  const name = fields.name?.trim()
  if (name) {
    const { user_id } = db.prepare('SELECT user_id FROM saved_exercises WHERE id = ?').get(savedId)
    const holder = findByName(user_id, name)
    if (holder && holder.id !== savedId) throw new NameTakenError(holder.name)
    columns.push('name', 'name_key')
    values.push(name, nameKey(name))
  }
  if (columns.length === 0) return
  db.prepare(`UPDATE saved_exercises SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...values, savedId)
}

// The user's saved exercise with this name, left exactly as it is, or a new
// one made from `fields`.
function findOrCreate(userId, fields) {
  const name = fields.name.trim()
  const existing = findByName(userId, name)
  if (existing) return existing
  const { lastInsertRowid } = db.prepare(
    `INSERT INTO saved_exercises (user_id, name, name_key, ${FIELDS.join(', ')})
     VALUES (?, ?, ?, ${FIELDS.map(() => '?').join(', ')})`,
  ).run(userId, name, nameKey(name), ...FIELDS.map((field) => toColumn(field, fields[field])))
  return db.prepare('SELECT * FROM saved_exercises WHERE id = ?').get(lastInsertRowid)
}

function getCard(id) {
  return db.prepare('SELECT * FROM exercise_cards WHERE id = ?').get(id)
}

function getActiveCard(id) {
  return db.prepare('SELECT * FROM exercise_cards WHERE id = ? AND deleted_at IS NULL').get(id)
}

function addCard(userId, savedId, day, sortOrder) {
  const { lastInsertRowid } = db.prepare(
    'INSERT INTO exercises (user_id, saved_id, day, sort_order) VALUES (?, ?, ?, ?)',
  ).run(userId, savedId, day, sortOrder ?? null)
  return getCard(lastInsertRowid)
}

// Puts a different exercise on this card. Other days keep the old one.
function pointCardAt(cardId, savedId) {
  db.prepare('UPDATE exercises SET saved_id = ? WHERE id = ?').run(savedId, cardId)
  return getCard(cardId)
}

// `fn` must be synchronous: anything awaited would run inside the transaction.
function transaction(fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

module.exports = { NameTakenError, nameKey, findByName, list, listNames, uniqueNames, findOrCreate, update, getCard, getActiveCard, addCard, pointCardAt, transaction }
