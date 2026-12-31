#!/usr/bin/env node
// Sends a command to the running GymBuddy server and shows its answer, e.g.
//   gymbuddy user add Dana
// It knows no commands itself; they're all in src/commands/.

const net = require('node:net')
const readline = require('node:readline')
const { Writable } = require('node:stream')
const SOCKET_PATH = require('../src/socketPath')

let muted = false
let input = null
let waiting = null
let inputEnded = false
const typedAhead = []

function fail(message) {
  console.error(message)
  process.exit(1)
}

function openInput() {
  const output = new Writable({
    write(chunk, _encoding, callback) {
      if (!muted) process.stdout.write(chunk)
      callback()
    },
  })
  input = readline.createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY, historySize: 0 })
  input.on('line', (line) => {
    if (waiting) waiting(line)
    else typedAhead.push(line)
  })
  // Ctrl+C, Ctrl+D or the end of piped input.
  input.on('close', () => {
    inputEnded = true
    // Answers piped in ahead of the questions are still to be used.
    if (!waiting) return
    process.stdout.write('\n')
    fail('Cancelled.')
  })
}

function ask(question, hidden) {
  return new Promise((resolve) => {
    if (!input) openInput()
    muted = false
    const prompt = hidden ? `${question} (hidden) ` : `${question} `
    if (inputEnded) {
      process.stdout.write(prompt)
      if (typedAhead.length === 0) {
        process.stdout.write('\n')
        fail('Cancelled.')
      }
    } else {
      input.setPrompt(prompt)
      input.prompt()
    }
    muted = hidden
    waiting = (line) => {
      waiting = null
      muted = false
      if (hidden) process.stdout.write('\n')
      resolve(line)
    }
    if (typedAhead.length > 0) waiting(typedAhead.shift())
  })
}

const socket = net.connect(SOCKET_PATH)
socket.setEncoding('utf8')

const send = (message) => socket.write(`${JSON.stringify(message)}\n`)

socket.on('connect', () => send({ command: process.argv.length > 2 ? process.argv.slice(2) : ['help'] }))

let buffer = ''
socket.on('data', (chunk) => {
  buffer += chunk
  const lines = buffer.split('\n')
  buffer = lines.pop()
  for (const line of lines) {
    const message = JSON.parse(line)
    if (message.print) console.log(message.print)
    if (message.ask) ask(message.ask, message.hidden).then((answer) => send({ answer }))
    if (message.done) process.exit(0)
  }
})

socket.on('error', (err) => {
  if (err.code === 'ENOENT' || err.code === 'ECONNREFUSED') fail('The GymBuddy server isn\'t running.')
  if (err.code === 'EACCES') fail('Not allowed. Run this as the Linux user the GymBuddy server runs as.')
  fail(`Couldn't reach the GymBuddy server: ${err.message}`)
})
socket.on('close', () => fail('The GymBuddy server closed the connection.'))
