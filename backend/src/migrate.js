const fs = require('node:fs')
const path = require('node:path')
const { logInfo, logWarn, logError } = require('./logger')

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations')
const BACKUP_DIR = path.join(__dirname, '..', 'data', 'backups')

// Migration files are named NNN-short-name.js, e.g. 001-add-gym-duration.js.
function loadMigrations(dir) {
  if (!fs.existsSync(dir)) return []
  const migrations = fs.readdirSync(dir)
    .map((file) => ({ file, match: /^(\d+)-.+\.js$/.exec(file) }))
    .filter(({ match }) => match)
    .map(({ file, match }) => ({ file, version: Number(match[1]) }))
    .sort((a, b) => a.version - b.version)

  migrations.forEach((m, i) => {
    if (i > 0 && migrations[i - 1].version === m.version) {
      throw new Error(`Two migrations share number ${m.version}: ${migrations[i - 1].file} and ${m.file}`)
    }
  })
  return migrations
}

// Runs every migration numbered above the database's user_version, in order.
// Each one runs in its own transaction together with the version bump, so it
// is either fully applied and recorded, or not applied at all.
function runMigrations(db, { dir = MIGRATIONS_DIR, backupDir = BACKUP_DIR } = {}) {
  const current = db.prepare('PRAGMA user_version').get().user_version
  const migrations = loadMigrations(dir)
  const latest = migrations.length ? migrations[migrations.length - 1].version : 0
  const pending = migrations.filter((m) => m.version > current)

  if (current > latest) {
    logWarn(`Database is at migration ${current}, newer than this code (${latest}). Is this the right branch?`)
    return
  }
  if (pending.length === 0) {
    logInfo(`Migrations: nothing to apply (database at ${current})`)
    return
  }

  logInfo(`Migrations: ${pending.length} to apply (database at ${current})`)
  fs.mkdirSync(backupDir, { recursive: true })
  const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-')
  const backupPath = path.join(backupDir, `pre-migration-${current}-${stamp}.db`)
  db.prepare('VACUUM INTO ?').run(backupPath)
  logInfo(`Migrations: database backed up to ${backupPath}`)

  for (const { file, version } of pending) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = require(path.join(dir, file)).up(db)
      // An async migration would commit before its work is done.
      if (result && typeof result.then === 'function') throw new Error('up() must be synchronous')
      db.exec(`PRAGMA user_version = ${version}`)
      db.exec('COMMIT')
      logInfo(`Migration APPLIED: ${file}${result ? ` (${result})` : ''}`)
    } catch (err) {
      db.exec('ROLLBACK')
      logError(`Migration FAILED and was rolled back: ${file}`, err)
      throw err
    }
  }
  logInfo(`Migrations: done, database at ${latest}`)
}

module.exports = { runMigrations }
