const fs = require('node:fs')
const path = require('node:path')
const db = require('../db')
const accounts = require('../accounts')
const { version } = require('../../package.json')
const { listLocations } = require('../backup')
const { SERVER_LOG_PATH } = require('../logger')
const { checkOpenAIHealth } = require('../openai')
const { pushEnabled } = require('../push')
const { isTailscaleConnected } = require('../tailscale')
const { formatPairs, formatDate, formatSize } = require('./format')

const DEFAULT_LOG_LINES = 20
const MAX_LOG_LINES = 500

function describeLogin() {
  const state = accounts.LOGIN_REQUIRED ? 'required' : 'not required'
  return accounts.GOOGLE_CLIENT_ID ? state : `${state}, Google login is not set up`
}

async function showStatus(io) {
  const { ok, message } = await checkOpenAIHealth()
  const { bavail, bsize } = fs.statfsSync(path.dirname(SERVER_LOG_PATH))
  io.printBlock('GymBuddy server:', formatPairs([
    ['Version', version],
    ['Running since', formatDate(Date.now() - process.uptime() * 1000)],
    ['Database', `${formatSize(fs.statSync(db.location()).size)}, migration ${db.prepare('PRAGMA user_version').get().user_version}`],
    ['Free disk space', `${(bavail * bsize / 1024 ** 3).toFixed(1)} GB`],
    ['Tailscale', isTailscaleConnected() ? 'connected' : 'NOT connected'],
    ['OpenAI', ok ? 'working' : `NOT working: ${message}`],
    ['Login', describeLogin()],
    ['Notifications', pushEnabled ? 'on' : 'off (no VAPID keys in .env)'],
    ...listLocations().map(({ folder, lastBackup, status }, i) => (
      [`Backup ${i + 1}`, `${status}, last ${lastBackup ? formatDate(lastBackup) : 'never'}, ${folder}`]
    )),
  ]))
}

// Entries start with their time, and an error's details follow on more lines.
function readLogEntries() {
  if (!fs.existsSync(SERVER_LOG_PATH)) return []
  return fs.readFileSync(SERVER_LOG_PATH, 'utf8').trimEnd().split(/\n(?=\[\d)/).filter(Boolean)
}

function showLog(io, filter) {
  const onlyErrors = filter?.toLowerCase() === 'errors'
  const count = onlyErrors || filter === undefined ? DEFAULT_LOG_LINES : Number(filter)
  if (!Number.isInteger(count) || count < 1 || count > MAX_LOG_LINES) {
    io.print(`The number of entries has to be from 1 to ${MAX_LOG_LINES}, or "errors".`)
    return
  }
  const entries = readLogEntries().filter((entry) => !onlyErrors || /^\[[^\]]+\] \[(ERROR|WARN)\]/.test(entry)).slice(-count)
  if (entries.length === 0) {
    io.print('Nothing to show.')
    return
  }
  io.printBlock(onlyErrors ? 'Latest errors and warnings:' : 'Latest log entries:', entries.flatMap((entry) => entry.split('\n')))
}

module.exports = [
  {
    name: 'status', args: [0, 0], summary: 'Show the server status',
    details: 'Shows the version, uptime, database, connections and backups. The OpenAI check sends a small test request, so it may take a few seconds.', run: showStatus,
  },
  {
    name: 'log', usage: '[number|errors]', args: [0, 1], summary: 'Show recent server log entries',
    details: `Shows the last ${DEFAULT_LOG_LINES} entries by default. Give a number to show that many, or "errors" to show only errors and warnings.`,
    example: 'log errors', run: showLog,
  },
  { name: 'version', args: [0, 0], summary: 'Show the server version', run: (io) => io.print(`GymBuddy server ${version}`) },
]
