// Lets the `gymbuddy` command (bin/gymbuddy.js) reach the running server.
// Both sides send one JSON object per line:
//   command -> server: { command: [words] }, then { answer } for each question
//   server -> command: { print }, { ask, hidden }, { done }

const fs = require('node:fs')
const net = require('node:net')
const SOCKET_PATH = require('./socketPath')
const { runCommand } = require('./commands')
const { logCli, logError, logWarn } = require('./logger')

const MAX_MESSAGE_LENGTH = 64 * 1024
const IS_SOCKET_FILE = process.platform !== 'win32'

const connections = new Set()
let server = null

function handleConnection(socket) {
  let buffer = ''
  let started = false
  let answerQuestion = null

  const send = (message) => {
    if (socket.writable) socket.write(`${JSON.stringify(message)}\n`)
  }
  const answer = (value) => {
    const resolve = answerQuestion
    answerQuestion = null
    resolve?.(value)
  }
  const io = {
    // Also goes to the server's own log, like a command typed there.
    print: (message) => {
      logCli(message)
      send({ print: message })
    },
    printBlock: (title, items) => send({ print: [title, ...items.map((item) => `  ${item}`)].join('\n') }),
    ask: (question, { hidden = false } = {}) => new Promise((resolve) => {
      if (socket.destroyed) {
        resolve(null)
        return
      }
      answerQuestion = resolve
      send({ ask: question, hidden })
    }),
  }

  async function handleMessage(message) {
    if (started) {
      if (typeof message.answer === 'string') answer(message.answer)
      return
    }
    if (!Array.isArray(message.command) || !message.command.every((word) => typeof word === 'string')) return
    started = true
    try {
      await runCommand(message.command, io)
    } catch (err) {
      logError('gymbuddy command', err)
      send({ print: 'That failed. The server log has the details.' })
    }
    send({ done: true })
    socket.end()
  }

  connections.add(socket)
  socket.setEncoding('utf8')
  socket.on('data', (chunk) => {
    buffer += chunk
    const lines = buffer.split('\n')
    buffer = lines.pop()
    if (buffer.length > MAX_MESSAGE_LENGTH) {
      socket.destroy()
      return
    }
    for (const line of lines) {
      let message
      try {
        message = JSON.parse(line)
      } catch {
        socket.destroy()
        return
      }
      if (message && typeof message === 'object') handleMessage(message)
    }
  })
  socket.on('error', () => {})
  // Leaving in the middle of a question counts as not answering it.
  socket.on('close', () => {
    connections.delete(socket)
    answer(null)
  })
}

// A crash leaves the socket file behind, and listening on it again would fail.
// Only remove it if nothing answers there.
function removeLeftoverSocket() {
  return new Promise((resolve) => {
    if (!IS_SOCKET_FILE || !fs.existsSync(SOCKET_PATH)) {
      resolve()
      return
    }
    const probe = net.connect(SOCKET_PATH)
    probe.on('connect', () => {
      probe.destroy()
      resolve()
    })
    probe.on('error', (err) => {
      if (err.code === 'ECONNREFUSED') fs.rmSync(SOCKET_PATH, { force: true })
      resolve()
    })
  })
}

// The app works without this, so a failure is only a warning.
async function startCommandSocket() {
  await removeLeftoverSocket()
  server = net.createServer(handleConnection)
  server.on('error', (err) => logWarn(`The gymbuddy command won't work: ${err.message}`))
  // The file is created during listen(), so this makes it private to this
  // Linux user from the start.
  const previousUmask = IS_SOCKET_FILE ? process.umask(0o177) : null
  try {
    server.listen(SOCKET_PATH)
  } finally {
    if (IS_SOCKET_FILE) process.umask(previousUmask)
  }
}

function stopCommandSocket() {
  server?.close()
  for (const socket of connections) socket.destroy()
}

module.exports = { startCommandSocket, stopCommandSocket }
