const backup = require('../backup')
const { formatTable, formatDate, formatSize, confirm } = require('./format')

const formatEvery = (days) => (days === 1 ? 'every day' : `every ${days} days`)

function pick(list, number) {
  return /^\d+$/.test(number) ? list[Number(number) - 1] : undefined
}

function pickLocation(io, number) {
  const location = pick(backup.listLocations(), number)
  if (!location) io.print('No location with that number. "backup list" shows them.')
  return location
}

function pickConnectedLocation(io, number) {
  const location = pickLocation(io, number)
  if (!location || backup.isConnected(location)) return location
  io.print(`${location.folder} is not connected.`)
  return undefined
}

// Expected problems are shown as they are; anything else is a bug and goes to
// the log.
const explained = (run) => async (io, ...args) => {
  try {
    await run(io, ...args)
  } catch (err) {
    if (!(err instanceof backup.BackupError)) throw err
    io.print(err.message)
  }
}

function backUpNow(io) {
  const results = backup.backUpEverywhere()
  if (results.length === 0) io.print('There are no backup locations. Add one with "backup add <folder>".')
  for (const { folder, error } of results) {
    io.print(error ? `NOT backed up to ${folder}: ${error}` : `Backed up to ${folder}`)
  }
}

function listLocations(io) {
  const locations = backup.listLocations()
  if (locations.length === 0) {
    io.print('There are no backup locations. Add one with "backup add <folder>".')
    return
  }
  io.printBlock('Backup locations:', formatTable(
    ['Location', 'Folder', 'Frequency', 'Last backup', 'Status'],
    locations.map(({ folder, everyDays, lastBackup, status }, i) => (
      [i + 1, folder, formatEvery(everyDays), lastBackup ? formatDate(lastBackup) : 'never', status]
    )),
  ))
}

function addLocation(io, folder) {
  const { number, location, sameDrive } = backup.addLocation(folder)
  io.print(`Added location ${number}: ${location.folder}, ${formatEvery(location.everyDays)}`)
  if (sameDrive) io.print('Note: this folder is on the same drive as GymBuddy\'s data, so it won\'t help if that drive fails.')
  const error = backup.backUpTo(location, 'gymbuddy-')
  io.print(error ? `The first backup failed: ${error}` : 'Made the first backup.')
}

async function removeLocation(io, number) {
  const location = pickLocation(io, number)
  if (!location) return
  if (!(await confirm(io, `Stop backing up to ${location.folder}? The backups already there are kept.`))) return
  backup.removeLocation(location.folder)
  io.print(`Removed ${location.folder}. Later locations moved up a number.`)
}

function setFrequency(io, number, days) {
  const location = pickLocation(io, number)
  if (!location) return
  if (!/^\d+$/.test(days) || Number(days) < 1 || Number(days) > 365) {
    io.print('The frequency has to be a whole number of days, from 1 to 365.')
    return
  }
  backup.setFrequency(location.folder, Number(days))
  io.print(`Backing up to ${location.folder} ${formatEvery(Number(days))}`)
}

const formatFile = ({ file, kind, madeAt, size }, i) => [i + 1, formatDate(madeAt), formatSize(size), kind, file]
const FILE_HEADERS = ['File', 'Created', 'Size', 'Type', 'Name']

function listAllFiles(io) {
  const locations = backup.listLocations().map((location, i) => ({ ...location, number: i + 1 }))
  const rows = locations.filter(backup.isConnected).flatMap(({ folder, number }) => (
    backup.listFiles(folder).map((file, i) => [number, ...formatFile(file, i)])
  ))
  io.printBlock('Available backups:', [
    ...formatTable(['Location', ...FILE_HEADERS], rows),
    ...locations.map((location) => (
      `Location ${location.number}: ${location.folder}${backup.isConnected(location) ? '' : ' (not connected)'}`
    )),
  ])
}

function listFiles(io, number) {
  if (number === undefined) {
    listAllFiles(io)
    return
  }
  const location = pickConnectedLocation(io, number)
  if (!location) return
  io.printBlock(`Available backups in ${location.folder}:`, formatTable(
    FILE_HEADERS,
    backup.listFiles(location.folder).map(formatFile),
  ))
}

async function restore(io, locationNumber, fileNumber) {
  const location = pickConnectedLocation(io, locationNumber)
  if (!location) return
  const chosen = pick(backup.listFiles(location.folder), fileNumber)
  if (!chosen) {
    io.print(`No backup with that number. "backup files ${locationNumber}" shows them.`)
    return
  }
  io.print(`This replaces the data of ALL users with ${chosen.file}, made ${formatDate(chosen.madeAt)}.`)
  if (!(await confirm(io, 'Everything saved since then is undone. Continue?'))) return
  const safetyCopy = await backup.restoreBackup(location.folder, chosen.file)
  io.print('Restored. Close and reopen the app on every device.')
  io.print(`The data from before is in ${backup.LOCAL_DIR}, as ${safetyCopy}`)
}

module.exports = {
  name: 'backup',
  summary: 'Manage backups',
  terms: {
    location: 'A folder that backups are saved to, such as one on a USB drive. Given by its number in "backup list".',
    folder: 'The full path of an existing folder.',
    days: 'The number of days between automatic backups, from 1 to 365.',
    file: 'A single backup within a location. Given by its number in "backup files".',
  },
  commands: [
    {
      name: 'now', args: [0, 0], summary: 'Create a backup in every location',
      details: 'Backups created this way are never deleted automatically.', run: backUpNow,
    },
    { name: 'list', args: [0, 0], summary: 'List the backup locations and their status', run: listLocations },
    {
      name: 'add', usage: '<folder>', args: 'text', summary: 'Add a backup location',
      details: `Creates a first backup immediately, then one every few days. The ${backup.MAX_AUTOMATIC_BACKUPS} most recent automatic backups are kept. Exercise photos are included.`,
      example: 'backup add /mnt/usb/gymbuddy', run: explained(addLocation),
    },
    {
      name: 'remove', usage: '<location>', args: [1, 1], summary: 'Remove a backup location',
      details: 'Stops creating backups in this location. Its existing backups are not deleted.',
      example: 'backup remove 2', run: removeLocation,
    },
    {
      name: 'frequency', usage: '<location> <days>', args: [2, 2], summary: 'Set how often a location is backed up',
      example: 'backup frequency 2 1', run: setFrequency,
    },
    {
      name: 'files', usage: '[location]', args: [0, 1], summary: 'List the available backups',
      details: 'Lists the backups in every location, or only in the one given.',
      example: 'backup files 2', run: listFiles,
    },
    {
      name: 'restore', usage: '<location> <file>', args: [2, 2], summary: 'Restore all data from a backup',
      details: 'Replaces the data of all users. Asks for confirmation and creates a backup of the current data first.',
      example: 'backup restore 2 5', run: explained(restore),
    },
  ],
}
