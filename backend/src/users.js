const db = require('./db')
const { isValidStoredFilename } = require('./exercisePhotos')
const photoSweep = require('./photoSweep')

const MAX_NAME_LENGTH = 50

const findUser = (name) => db.prepare('SELECT id, name FROM users WHERE name = ? COLLATE NOCASE').get(name)

// Clears everything stored for a user id. The tables are looked up instead of
// listed, so one added later can't be forgotten: anything left behind would go
// to the next user who gets the same id.
function deleteUserData(userId) {
  const photos = db.prepare('SELECT DISTINCT photo FROM saved_exercises WHERE user_id = ? AND photo IS NOT NULL').all(userId)
  db.prepare('DELETE FROM chat_messages WHERE saved_exercise_id IN (SELECT id FROM saved_exercises WHERE user_id = ?)').run(userId)
  const tables = db.prepare(
    "SELECT m.name FROM sqlite_master m JOIN pragma_table_info(m.name) c WHERE m.type = 'table' AND c.name = 'user_id'",
  ).all()
  for (const { name } of tables) db.prepare(`DELETE FROM "${name}" WHERE user_id = ?`).run(userId)
  db.prepare('DELETE FROM user_profile WHERE id = ?').run(userId)

  // The photo sweep deletes the files themselves.
  const stillUsed = db.prepare('SELECT 1 FROM saved_exercises WHERE photo = ?')
  for (const { photo } of photos) {
    if (isValidStoredFilename(photo) && !stillUsed.get(photo)) photoSweep.markOrphaned(photo)
  }
}

// All or nothing, so a failure can't leave a half-changed user.
function inTransaction(run) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = run()
    db.exec('COMMIT')
    return result
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

// Call inside a transaction. Returns the new user's id.
function insertUser(name) {
  const { lastInsertRowid } = db.prepare('INSERT INTO users (name) VALUES (?)').run(name)
  // Ids get reused, and removing a user used to leave some data behind.
  deleteUserData(lastInsertRowid)
  db.prepare('INSERT INTO user_profile (id) VALUES (?)').run(lastInsertRowid)
  return lastInsertRowid
}

// Two users can't share a name, so a second "Dana" becomes "Dana 2".
function makeUniqueName(wanted) {
  const base = wanted.replace(/\p{C}/gu, '').trim().slice(0, MAX_NAME_LENGTH) || 'User'
  let name = base
  for (let i = 2; findUser(name); i++) name = `${base} ${i}`
  return name
}

module.exports = { findUser, deleteUserData, inTransaction, insertUser, makeUniqueName }
