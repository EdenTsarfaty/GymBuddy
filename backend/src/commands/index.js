// The commands the server understands. This is the only list: the server's own
// terminal and the `gymbuddy` command (see commandSocket.js) both run them
// through runCommand, so neither can do something the other can't.
//
// An entry is either a command, or a group with `commands` of its own:
//   name, summary   shown in help
//   args            [min, max] number of values, or 'text' for a single one
//                   that may contain spaces without quotes
//   usage           the values, as shown in help
//   details, example   shown in the command's own help
//   terms           on a group: what the values in its usages mean
//   run(io, ...values)
//
// `io` is whoever sent the command:
//   print(message)               one line of answer
//   printBlock(title, items)     a heading with lines under it
//   ask(question, { hidden })    resolves to what they typed, or null if they
//                                left without answering

const { formatPairs } = require('./format')

const ENTRIES = [
  require('./user'),
  require('./backup'),
  require('./key'),
  require('./model'),
  ...require('./server'),
  {
    name: 'help', usage: '[command]', args: [0, 2], summary: 'Show help for a command',
    example: 'help backup add', run: showHelp,
  },
]

const find = (entries, word) => entries.find(({ name }) => name === word?.toLowerCase())
const withUsage = (name, { usage }) => (usage ? `${name} ${usage}` : name)

function showAllCommands(io, title = 'Commands:') {
  io.printBlock(title, [
    ...formatPairs(ENTRIES.map(({ name, summary }) => [name, summary])),
    'For details, type "help" and a command, such as "help backup" or "help backup add".',
  ])
}

// The values in a usage line that need explaining, as lines for help.
function explainTerms(terms = {}, usages) {
  return Object.entries(terms)
    .filter(([term]) => usages.some((usage) => usage?.includes(`<${term}>`) || usage?.includes(`[${term}]`)))
    .map(([term, meaning]) => [`<${term}>`, meaning])
}

function showGroup(io, group, title = `${group.summary}: ${group.name} <command>`) {
  const terms = explainTerms(group.terms, group.commands.map(({ usage }) => usage))
  io.printBlock(title, [
    ...formatPairs(group.commands.map((command) => [withUsage(command.name, command), command.summary])),
    ...(terms.length > 0 ? ['', ...formatPairs(terms)] : []),
  ])
}

function showUsage(io, name, command, group, title) {
  io.printBlock(title, formatPairs([
    ['Usage:', withUsage(name, command)],
    ...(command.example ? [['Example:', command.example]] : []),
    ...explainTerms(group?.terms, [command.usage]),
  ]))
}

function showCommand(io, name, command, group) {
  showUsage(io, name, command, group, `${command.summary}.${command.details ? ` ${command.details}` : ''}`)
}

// None of the "unknown" answers repeat what was typed: a mistyped key command
// could hold the key, and answers go to the server log.
function showHelp(io, word, subWord) {
  if (word === undefined) {
    showAllCommands(io)
    return
  }
  const entry = find(ENTRIES, word)
  if (!entry) {
    showAllCommands(io, 'Unknown command. Available commands:')
    return
  }
  if (!entry.commands) {
    showCommand(io, entry.name, entry)
    return
  }
  const command = find(entry.commands, subWord)
  if (command) {
    showCommand(io, `${entry.name} ${command.name}`, command, entry)
    return
  }
  showGroup(io, entry, subWord === undefined ? undefined : `Unknown "${entry.name}" command. Available commands:`)
}

// Splits a typed line the way a shell would: "Dana Smith" in quotes is one word.
function splitWords(line) {
  return [...line.matchAll(/"([^"]*)"|(\S+)/g)].map(([, quoted, plain]) => quoted ?? plain)
}

async function runCommand(words, io) {
  let [word, ...values] = words
  let command = find(ENTRIES, word)
  if (!command) {
    showAllCommands(io, 'Unknown command. Available commands:')
    return
  }
  let name = command.name
  let group = null
  if (command.commands) {
    group = command;
    [word, ...values] = values
    command = find(group.commands, word)
    if (!command) {
      showHelp(io, group.name, word)
      return
    }
    name = `${group.name} ${command.name}`
  }

  if (command.args === 'text' && values.length > 0) values = [values.join(' ').trim()]
  const [min, max] = command.args === 'text' ? [1, 1] : command.args
  if (values.length < min || values.length > max) {
    showUsage(io, name, command, group, values.length < min ? 'Missing value.' : 'Too many values.')
    return
  }
  await command.run(io, ...values)
}

module.exports = { runCommand, splitWords }
