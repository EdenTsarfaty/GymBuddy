const db = require('../db')
const accounts = require('../accounts')
const { backUpLocally } = require('../backup')
const streak = require('../streak')
const streakGuardian = require('../streakGuardian')
const { findUser, deleteUserData, inTransaction, insertUser } = require('../users')
const { formatTable, formatDate, confirm } = require('./format')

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
  const users = db.prepare(
    `SELECT u.id, u.name, a.email, a.last_login_at FROM users u
     LEFT JOIN accounts a ON a.user_id = u.id ORDER BY u.id`,
  ).all()
  const waiting = db.prepare('SELECT email FROM accounts WHERE user_id IS NULL ORDER BY email').all()
  io.printBlock('Users:', formatTable(
    ['ID', 'Name', 'Google account', 'Last login', 'Streak Guardian'],
    [
      ...users.map(({ id, name, email, last_login_at: lastLogin }) => [
        id, name, email ?? '-', lastLogin ? formatDate(lastLogin) : email ? 'never' : '-', streakGuardian.isEnabled(id) ? 'on' : 'off',
      ]),
      ...waiting.map(({ email }) => ['-', '(new user)', email, 'never', '-']),
    ],
  ))
}

function addUser(io, name) {
  if (!isNameUsable(io, name)) return
  const id = inTransaction(() => insertUser(name))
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

function isEmailUsable(io, email) {
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !/\p{C}/u.test(email)) return true
  io.print(`"${email}" is not an email address`)
  return false
}

function linkUser(io, name, email) {
  const user = findUser(name)
  if (!user) {
    io.print(`No user named "${name}"`)
    return
  }
  if (!isEmailUsable(io, email)) return
  const current = accounts.findByUser(user.id)
  if (current) {
    io.print(current.email.toLowerCase() === email.toLowerCase()
      ? `"${user.name}" is already linked to ${current.email}`
      : `"${user.name}" is already linked to ${current.email}. Run "user unlink ${current.email}" first.`)
    return
  }
  const owner = accounts.findByEmail(email)
  if (owner?.user_id) {
    const { name: ownerName } = db.prepare('SELECT name FROM users WHERE id = ?').get(owner.user_id)
    io.print(`${owner.email} is already linked to "${ownerName}"`)
    return
  }
  accounts.linkEmail(user.id, email.toLowerCase())
  io.print(`Linked "${user.name}" to ${email.toLowerCase()}`)
}

function allowEmail(io, email) {
  if (!isEmailUsable(io, email)) return
  if (accounts.findByEmail(email)) {
    io.print(`${email.toLowerCase()} is already allowed`)
    return
  }
  accounts.allowEmail(email.toLowerCase())
  io.print(`Allowed ${email.toLowerCase()}. A new user is created when they first log in.`)
}

function unlinkEmail(io, email) {
  const account = accounts.findByEmail(email)
  if (!account) {
    io.print(`${email} is not allowed or linked`)
    return
  }
  accounts.unlinkEmail(account)
  const user = account.user_id && db.prepare('SELECT name FROM users WHERE id = ?').get(account.user_id)
  io.print(user
    ? `${account.email} can no longer log in, and was logged out everywhere. The data of "${user.name}" is kept.`
    : `${account.email} can no longer log in`)
}

module.exports = {
  name: 'user',
  summary: 'Manage users',
  terms: {
    name: 'The user\'s name, as shown by "user list".',
    old: 'The user\'s current name, as shown by "user list".',
    new: 'The name to change it to.',
    email: 'The address of the person\'s Google account.',
    date: 'The date of the missed workout, as year-month-day.',
  },
  commands: [
    { name: 'list', args: [0, 0], summary: 'List all users and their Google accounts', run: listUsers },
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
      name: 'link', usage: '<name> <email>', args: [2, 2], summary: 'Let an existing user log in with Google',
      details: 'The user keeps all of their data. Each user can have one Google account.',
      example: 'user link Dana dana@gmail.com', run: linkUser,
    },
    {
      name: 'allow', usage: '<email>', args: [1, 1], summary: 'Let a new person log in with Google',
      details: 'Creates a new user when they first log in, named after their Google account. For someone who already has a user, use "user link".',
      example: 'user allow dana@gmail.com', run: allowEmail,
    },
    {
      name: 'unlink', usage: '<email>', args: [1, 1], summary: 'Stop a Google account from logging in',
      details: 'Logs the person out on all of their devices. Their user and data are kept, and "user link" gives access back.',
      example: 'user unlink dana@gmail.com', run: unlinkEmail,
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
