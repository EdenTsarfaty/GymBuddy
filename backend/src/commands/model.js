const { setEnvKey } = require('../envFile')
const { getExerciseModel, getPlanModel, getChatContextWindow, checkOpenAIHealth } = require('../openai')
const { formatTable } = require('./format')

const MODELS = {
  exercise: { envKey: 'OPENAI_MODEL', get: getExerciseModel, usedFor: 'adding and swapping single exercises' },
  plan: { envKey: 'OPENAI_PLAN_MODEL', get: getPlanModel, usedFor: 'plans, whole days, photos and chat' },
}
const NAMES = Object.keys(MODELS)

function showModels(io) {
  io.printBlock('OpenAI models:', formatTable(
    ['Name', 'Model', 'Used for'],
    Object.entries(MODELS).map(([name, { get, usedFor }]) => [name, get(), usedFor]),
  ))
}

async function setModel(io, typedName, model) {
  const name = typedName.toLowerCase()
  if (!Object.hasOwn(MODELS, name)) {
    io.print(`The first value has to be one of: ${NAMES.join(', ')}`)
    return
  }
  if (!/^[\w.:-]+$/.test(model)) {
    io.print('That isn\'t a model name.')
    return
  }
  io.print('Trying the model...')
  const { ok, message } = await checkOpenAIHealth(model)
  if (!ok) {
    io.print(`Nothing was changed. ${message}`)
    return
  }
  setEnvKey(MODELS[name].envKey, model)
  io.print(`The ${name} model is now ${model}`)
  if (name === 'plan') {
    io.print(`Chat assumes it can read ${getChatContextWindow().toLocaleString('en-US')} tokens. If this model's limit is lower, set OPENAI_CONTEXT_WINDOW in .env and restart.`)
  }
}

module.exports = {
  name: 'model',
  summary: 'Manage OpenAI models',
  terms: {
    'exercise|plan': `Which model to change. "exercise" is used for ${MODELS.exercise.usedFor}; "plan" is used for ${MODELS.plan.usedFor}.`,
    model: 'The model\'s name, as listed by OpenAI.',
  },
  commands: [
    { name: 'show', args: [0, 0], summary: 'Show the models currently in use', run: showModels },
    {
      name: 'set', usage: `<${NAMES.join('|')}> <model>`, args: [2, 2], summary: 'Change a model',
      details: 'The new model is tested first, and is only saved if OpenAI accepts it. Takes effect immediately.',
      example: 'model set plan gpt-6-luna', run: setModel,
    },
  ],
}
