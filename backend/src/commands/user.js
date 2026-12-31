const db = require('../db')
const { backUpLocally } = require('../backup')
const { isValidStoredFilename } = require('../exercisePhotos')
const photoSweep = require('../photoSweep')
const streak = require('../streak')
const streakGuardian = require('../streakGuardian')
const { formatTable, confirm } = require('./format')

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

// All or nothing, so a failure can't leave a half-removed user.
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

// Names are how the commands find a user, so two users can't share one.
function isNameUsable(io, name, renamedUser) {
  if (!name || /\p{C}/u.test(name)) {
    io.print('That name can\'t be used.')
    return false
  }
  const existing = findUser(name)
  if (existing && existing.id !== renamedUser?.id) {
    io.print(`There already is a user named "${existing.name}" (id ${existing.id})`)
    return false
  }
  return true
}

function listUsers(io) {
  const users = db.prepare('SELECT id, name FROM users ORDER BY id').all()
  io.printBlock('Users:', formatTable(
    ['ID', 'Name', 'Streak Guardian'],
    users.map(({ id, name }) => [id, name, streakGuardian.isEnabled(id) ? 'on' : 'off']),
  ))
}

function addUser(io, name) {
  if (!isNameUsable(io, name)) return
  const id = inTransaction(() => {
    const { lastInsertRowid } = db.prepare('INSERT INTO users (name) VALUES (?)').run(name)
    // Ids get reused, and removing a user used to leave some data behind.
    deleteUserData(lastInsertRowid)
    db.prepare('INSERT INTO user_profile (id) VALUES (?)').run(lastInsertRowid)
    return lastInsertRowid
  })
  io.print(`Added user "${name}" (id ${id})`)
}

async function removeUser(io, name) {
  const user = findUser(name)
  if (!user) {
    io.print(`No user named "${name}"`)
    return
  }
  if (!(await confirm(io, `Remove user "${user.name}" (id ${user.id}) and all their data?`))) return
  // If the backup fails, this stops here and nothing is removed.
  io.print(`Backed up the database to ${backUpLocally('before-remove-')}`)
  inTransaction(() => {
    deleteUserData(user.id)
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  })
  io.print(`Removed user "${user.name}" (id ${user.id}) and all their data`)
}

function renameUser(io, oldName, newName) {
  const user = findUser(oldName)
  if (!user) {
    io.print(`No user named "${oldName}"`)
    return
  }
  if (!isNameUsable(io, newName, user)) return
  db.prepare('UPDATE users SET name = ? WHERE id = ?').run(newName, user.id)
  io.print(`Renamed user "${user.name}" to "${newName}" (id ${user.id})`)
}

function unlockStreakGuardian(io, name) {
  const user = findUser(name)
  if (!user) {
    io.print(`No user named "${name}"`)
    return
  }
  if (!streakGuardian.isEnabled(user.id)) {
    io.print(`Streak Guardian is already off for "${user.name}"`)
    return
  }
  streakGuardian.unlock(user.id)
  io.print(`Streak Guardian is now off for "${user.name}", and its password is cleared`)
}

// For a missed workout that should have been covered by a streak freeze.
async function freezeDate(io, name, date) {
  const user = findUser(name)
  if (!user) {
    io.print(`No user named "${name}"`)
    return
  }
  const problem = streak.getFreezeProblem(user.id, date)
  if (problem) {
    io.print(problem)
    return
  }
  if (!(await confirm(io, `Freeze ${streak.weekdayName(date)}, ${date} for "${user.name}"?`))) return
  const { current_streak: current } = streak.freezeDate(user.id, date)
  io.print(`Froze ${date} for "${user.name}". Their streak is now ${current}.`)
}

module.exports = {
  name: 'user',
  summary: 'Manage users',
  terms: {
    name: 'The user\'s name, as shown by "user list".',
    old: 'The user\'s current name, as shown by "user list".',
    new: 'The name to change it to.',
    date: 'The date of the missed workout, as year-month-day.',
  },
  commands: [
    { name: 'list', args: [0, 0], summary: 'List all users', run: listUsers },
    {
      name: 'add', usage: '<name>', args: 'text', summary: 'Create a new user',
      details: 'The user starts with an empty plan. Names must be unique.',
      example: 'user add Dana', run: addUser,
    },
    {
      name: 'remove', usage: '<name>', args: 'text', summary: 'Permanently delete a user and their data',
      details: 'Asks for confirmation and creates a backup first.',
      example: 'user remove Dana', run: removeUser,
    },
    {
      name: 'rename', usage: '<old> <new>', args: [2, 2], summary: 'Rename a user',
      details: 'Names that contain spaces must be in quotes.',
      example: 'user rename "Dana Smith" Dana', run: renameUser,
    },
    {
      name: 'freeze', usage: '<name> <date>', args: [2, 2], summary: 'Apply a streak freeze to a missed workout',
      details: 'Protects the streak for a single past date on which a planned workout was missed.',
      example: 'user freeze Dana 2026-12-19', run: freezeDate,
    },
    {
      name: 'sg-unlock', usage: '<name>', args: 'text', summary: 'Disable Streak Guardian for a user',
      details: 'Use this when a user has forgotten their Streak Guardian password. It disables Streak Guardian and clears the password, so the user can set it up again.',
      example: 'user sg-unlock Dana', run: unlockStreakGuardian,
    },
  ],
}
