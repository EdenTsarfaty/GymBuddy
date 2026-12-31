const { execFile } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { promisify } = require('node:util')
const sqlite = require('node:sqlite')
const db = require('./db')
const { EXERCISE_PHOTOS_DIR, isValidStoredFilename } = require('./exercisePhotos')
const { logInfo, logWarn, logError } = require('./logger')

const DATA_DIR = path.join(__dirname, '..', 'data')
// Always used for the copies made before something risky (a migration, an
// update, removing a user, a restore), and the first automatic location.
const LOCAL_DIR = path.join(DATA_DIR, 'backups')
// The folders to back up to. A file rather than a database table: folders
// belong to this machine, and the Pi's database gets copied to the laptop.
const LOCATIONS_PATH = path.join(DATA_DIR, 'backup-locations.json')
// Left in every added folder. An unplugged drive's folder can still exist, and
// without this check backups would quietly go to the disk underneath it.
const MARKER = '.gymbuddy-backups'
const PHOTOS = 'photos'
const PARTIAL = '.partial'
const DEFAULT_EVERY_DAYS = 3
const MAX_AUTOMATIC_BACKUPS = 4
const DAY_MS = 24 * 60 * 60 * 1000

// Every kind is a file name prefix. Only automatic ones are ever deleted by
// themselves. migrate.js, scripts/update-pi.sh and scripts/pull-db.ps1 make the
// last three; the two scripts name files in local time, everything else in UTC.
const KINDS = [
  { prefix: 'gymbuddy-', label: 'automatic' },
  { prefix: 'manual-', label: 'manual' },
  { prefix: 'before-remove-', label: 'before removing a user' },
  { prefix: 'before-restore-', label: 'before a restore' },
  { prefix: 'pre-migration-', label: 'before a migration' },
  { prefix: 'pre-update-', label: 'before an update', localTime: true },
  { prefix: 'pre-pull-', label: 'before a pull', localTime: true },
]

// Shown to whoever typed the command, so these are written for them.
class BackupError extends Error {}

// ── Locations ────────────────────────────────────────────────────────────────

// Problems from the last attempt, by folder. Only until the next restart.
const failures = new Map()
const warnedAsDisconnected = new Set()

function readLocations() {
  if (!fs.existsSync(LOCATIONS_PATH)) return [{ folder: LOCAL_DIR, everyDays: DEFAULT_EVERY_DAYS, lastBackup: null }]
  return JSON.parse(fs.readFileSync(LOCATIONS_PATH, 'utf8'))
}

function saveLocations(locations) {
  const partial = LOCATIONS_PATH + PARTIAL
  fs.writeFileSync(partial, `${JSON.stringify(locations, null, 2)}\n`)
  fs.renameSync(partial, LOCATIONS_PATH)
}

function updateLocation(folder, values) {
  saveLocations(readLocations().map((location) => (location.folder === folder ? { ...location, ...values } : location)))
}

const isConnected = ({ folder }) => folder === LOCAL_DIR || fs.existsSync(path.join(folder, MARKER))

function getLocationStatus(location) {
  if (!isConnected(location)) return 'not connected'
  return failures.has(location.folder) ? `failed: ${failures.get(location.folder)}` : 'OK'
}

function listLocations() {
  return readLocations().map((location) => ({
    ...location,
    lastBackup: location.lastBackup ?? (isConnected(location) ? listFiles(location.folder)[0]?.madeAt : null) ?? null,
    status: getLocationStatus(location),
  }))
}

function addLocation(typedFolder) {
  if (!path.isAbsolute(typedFolder)) throw new BackupError('Use the full path of the folder.')
  if (!fs.statSync(typedFolder, { throwIfNoEntry: false })?.isDirectory()) {
    throw new BackupError('That folder doesn\'t exist. If it\'s on a drive, check that the drive is connected.')
  }
  const folder = fs.realpathSync(typedFolder)
  const locations = readLocations()
  if (locations.some((location) => location.folder === folder)) throw new BackupError('That folder is already a backup location.')

  const isLocal = folder === fs.realpathSync(DATA_DIR) + path.sep + path.basename(LOCAL_DIR)
  if (!isLocal) {
    try {
      fs.writeFileSync(path.join(folder, MARKER), 'GymBuddy backs up to this folder. Without this file, it treats the drive as not connected.\n')
    } catch (err) {
      throw new BackupError(`The server can't write to that folder (${err.code}).`)
    }
  }
  const location = { folder: isLocal ? LOCAL_DIR : folder, everyDays: DEFAULT_EVERY_DAYS, lastBackup: null }
  saveLocations([...locations, location])
  return {
    number: locations.length + 1,
    location,
    sameDrive: fs.statSync(folder).dev === fs.statSync(DATA_DIR).dev,
  }
}

function removeLocation(folder) {
  saveLocations(readLocations().filter((location) => location.folder !== folder))
  failures.delete(folder)
  warnedAsDisconnected.delete(folder)
  fs.rmSync(path.join(folder, MARKER), { force: true })
}

function setFrequency(folder, everyDays) {
  updateLocation(folder, { everyDays })
}

// ── Making backups ───────────────────────────────────────────────────────────

// From the file name, because copying a file on Windows keeps the original's
// modified time.
function getMadeAt(file, kind, fallback) {
  const match = /(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})\.db$/.exec(file)
  if (!match) return fallback
  const [, date, hours, minutes, seconds] = match
  return Date.parse(`${date}T${hours}:${minutes}:${seconds}${kind?.localTime ? '' : 'Z'}`) || fallback
}

// The backups in a folder, newest first.
function listFiles(folder) {
  if (!fs.existsSync(folder)) return []
  return fs.readdirSync(folder)
    .filter((file) => file.endsWith('.db'))
    .map((file) => {
      const { mtimeMs, size } = fs.statSync(path.join(folder, file))
      const kind = KINDS.find(({ prefix }) => file.startsWith(prefix))
      return { file, kind: kind?.label ?? 'other', madeAt: getMadeAt(file, kind, mtimeMs), size }
    })
    .sort((a, b) => b.madeAt - a.madeAt)
}

// Files get their real name only once they're completely on the disk, so an
// unplugged drive or a full disk can't leave a broken one that looks fine.
function finishFile(partial, target) {
  const handle = fs.openSync(partial, 'r+')
  try {
    fs.fsyncSync(handle)
  } finally {
    fs.closeSync(handle)
  }
  fs.renameSync(partial, target)
}

// A stored photo never changes, so only the missing ones are copied. They're
// never deleted from a backup, because older databases there may still use them.
function copyMissingPhotos(from, to) {
  if (!fs.existsSync(from)) return
  fs.mkdirSync(to, { recursive: true })
  const existing = new Set(fs.readdirSync(to))
  for (const file of fs.readdirSync(from)) {
    if (!isValidStoredFilename(file) || existing.has(file)) continue
    const target = path.join(to, file)
    fs.copyFileSync(path.join(from, file), target + PARTIAL)
    finishFile(target + PARTIAL, target)
  }
}

function writeBackup(folder, prefix) {
  if (folder === LOCAL_DIR) fs.mkdirSync(folder, { recursive: true })
  for (const file of fs.readdirSync(folder)) {
    if (file.endsWith(`.db${PARTIAL}`)) fs.rmSync(path.join(folder, file), { force: true })
  }
  const file = `${prefix}${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.db`
  const target = path.join(folder, file)
  db.prepare('VACUUM INTO ?').run(target + PARTIAL)
  finishFile(target + PARTIAL, target)
  copyMissingPhotos(EXERCISE_PHOTOS_DIR, path.join(folder, PHOTOS))
  logInfo(`Backup made: ${target}`)
  return file
}

const backUpLocally = (prefix) => writeBackup(LOCAL_DIR, prefix)

// Returns an error message, or null if it worked.
function backUpTo(location, prefix) {
  if (!isConnected(location)) return 'not connected'
  try {
    writeBackup(location.folder, prefix)
    updateLocation(location.folder, { lastBackup: Date.now() })
    failures.delete(location.folder)
    return null
  } catch (err) {
    // SQLite adds the file's path after a colon; the log has it in full.
    const message = err.code && err.code !== 'ERR_SQLITE_ERROR' ? err.code : err.message.split(': ')[0]
    failures.set(location.folder, message)
    logError(`Backup to ${location.folder}`, err)
    return message
  }
}

const backUpEverywhere = () => readLocations().map((location) => ({ ...location, error: backUpTo(location, 'manual-') }))

// Runs every hour, so a drive that comes back gets its backup soon after.
function runDueBackups({ verbose = false } = {}) {
  let locations
  try {
    locations = readLocations()
  } catch (err) {
    logError(`Reading ${LOCATIONS_PATH}`, err)
    return
  }
  if (locations.length === 0 && verbose) logWarn('Backups: there are no backup locations')

  for (const location of locations) {
    const { folder, everyDays } = location
    if (!isConnected(location)) {
      if (!warnedAsDisconnected.has(folder)) logWarn(`Backups: ${folder} is not connected`)
      warnedAsDisconnected.add(folder)
      continue
    }
    warnedAsDisconnected.delete(folder)

    const automatic = listFiles(folder).filter(({ kind }) => kind === 'automatic')
    const age = automatic.length > 0 ? Date.now() - automatic[0].madeAt : Infinity
    if (age < everyDays * DAY_MS) {
      if (verbose) logInfo(`Backups: ${folder} is up to date, next in ~${((everyDays * DAY_MS - age) / DAY_MS).toFixed(1)}d`)
      continue
    }
    if (backUpTo(location, 'gymbuddy-')) continue
    for (const { file } of automatic.slice(MAX_AUTOMATIC_BACKUPS - 1)) {
      fs.rmSync(path.join(folder, file), { force: true })
      logInfo(`Removed old backup: ${path.join(folder, file)}`)
    }
  }
}

// ── Restoring ────────────────────────────────────────────────────────────────

const getVersion = (database) => database.prepare('PRAGMA user_version').get().user_version

function checkDatabase(file) {
  let database
  try {
    database = new sqlite.DatabaseSync(file, { readOnly: true })
    const isIntact = database.prepare('PRAGMA integrity_check').get().integrity_check === 'ok'
    const isGymBuddy = !!database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'").get()
    return isIntact && isGymBuddy
  } catch {
    return false
  } finally {
    database?.close()
  }
}

let restoring = false

// Everything that can go wrong is tried on a copy first: is it intact, and can
// this version of the code bring it up to date? Then SQLite copies it into the
// open database in one transaction, so the server keeps running and every other
// part of it sees the restored data on its next query.
async function restoreBackup(folder, file) {
  if (restoring) throw new BackupError('Another restore is still running.')
  restoring = true
  const workDir = fs.mkdtempSync(path.join(DATA_DIR, 'restore-'))
  try {
    const copy = path.join(workDir, 'gymbuddy.db')
    fs.copyFileSync(path.join(folder, file), copy)
    if (!checkDatabase(copy)) throw new BackupError('That backup is damaged. Nothing was changed.')

    // Loading db.js sets up the schema and runs the migrations. It works on
    // whatever file it's given, so it gets the copy, in a process of its own.
    try {
      await promisify(execFile)(process.execPath, ['-e', 'require("./src/db").close(); process.exit(0)'], {
        cwd: path.join(__dirname, '..'),
        env: { ...process.env, GYMBUDDY_DB_PATH: copy },
      })
    } catch (err) {
      logError('Preparing a backup for restore', err)
      throw new BackupError('That backup couldn\'t be brought up to date with this version of the server. Nothing was changed.')
    }

    const source = new sqlite.DatabaseSync(copy)
    try {
      if (getVersion(source) !== getVersion(db)) {
        throw new BackupError('That backup is from a newer version of the server. Update the server first. Nothing was changed.')
      }
      copyMissingPhotos(path.join(folder, PHOTOS), EXERCISE_PHOTOS_DIR)
      const safetyCopy = backUpLocally('before-restore-')
      const { page_count: pages } = source.prepare('PRAGMA page_count').get()
      // All pages in one step, so nothing can see or write a half-restored one.
      await sqlite.backup(source, db.location(), { rate: pages })
      logInfo(`Restored ${path.join(folder, file)}`)
      return safetyCopy
    } finally {
      source.close()
    }
  } finally {
    restoring = false
    fs.rmSync(workDir, { recursive: true, force: true })
  }
}

module.exports = {
  BackupError,
  LOCAL_DIR,
  MAX_AUTOMATIC_BACKUPS,
  listLocations,
  addLocation,
  removeLocation,
  setFrequency,
  listFiles,
  isConnected,
  backUpLocally,
  backUpTo,
  backUpEverywhere,
  runDueBackups,
  restoreBackup,
}
