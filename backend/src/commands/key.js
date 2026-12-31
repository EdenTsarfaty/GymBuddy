const { setEnvKey } = require('../envFile')
const { formatTable, confirm } = require('./format')

const PROVIDERS = {
  openai: 'OPENAI_API_KEY',
  youtube: 'YOUTUBE_API_KEY',
  serper: 'SERPER_API_KEY',
}
const PROVIDER_USAGE = `<${Object.keys(PROVIDERS).join('|')}>`

function findEnvKey(io, provider) {
  const name = provider.toLowerCase()
  if (Object.hasOwn(PROVIDERS, name)) return PROVIDERS[name]
  // What was typed isn't repeated back: it could be the key itself.
  io.print(`Unknown provider. It has to be one of: ${Object.keys(PROVIDERS).join(', ')}`)
  return null
}

function listKeys(io) {
  io.printBlock('API keys:', formatTable(
    ['Provider', 'Key'],
    Object.entries(PROVIDERS).map(([provider, envKey]) => [provider, process.env[envKey] ? 'set' : 'not set']),
  ))
}

async function setKey(io, provider) {
  const envKey = findEnvKey(io, provider)
  if (!envKey) return
  const key = (await io.ask('Paste the key:', { hidden: true }))?.trim()
  if (!key) {
    io.print('Cancelled.')
    return
  }
  if (/\s/.test(key)) {
    io.print('A key can\'t contain spaces. Nothing was changed.')
    return
  }
  if (process.env[envKey] && !(await confirm(io, `${envKey} is already set. Overwrite?`))) return
  setEnvKey(envKey, key)
  io.print(`Updated ${envKey}`)
}

async function removeKey(io, provider) {
  const envKey = findEnvKey(io, provider)
  if (!envKey) return
  if (!process.env[envKey]) {
    io.print(`${envKey} is not set.`)
    return
  }
  if (!(await confirm(io, `Remove ${envKey}? There is no copy of it here.`))) return
  setEnvKey(envKey, '')
  io.print(`Removed ${envKey}`)
}

module.exports = {
  name: 'key',
  summary: 'Manage API keys',
  commands: [
    { name: 'list', args: [0, 0], summary: 'Show which API keys are configured', run: listKeys },
    {
      name: 'set', usage: PROVIDER_USAGE, args: [1, 1], summary: 'Set an API key',
      details: 'Prompts for the key, so that it is not saved in the terminal history. Takes effect immediately.',
      example: 'key set openai', run: setKey,
    },
    {
      name: 'remove', usage: PROVIDER_USAGE, args: [1, 1], summary: 'Remove an API key',
      details: 'Asks for confirmation. Features that depend on the key stop working immediately.',
      example: 'key remove serper', run: removeKey,
    },
  ],
}
