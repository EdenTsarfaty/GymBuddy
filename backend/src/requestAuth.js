const db = require('./db')
const accounts = require('./accounts')
const { logError, logWarn } = require('./logger')

// Everything else needs a login once REQUIRE_LOGIN is on. Photos are here
// because an <img> can't send a token; their names are random and can't be
// guessed.
const PUBLIC_ROUTES = new Set([
  '/api/health',
  '/api/auth/config',
  '/api/auth/google',
  '/api/exercise-photos/:filename',
])

function getToken(request) {
  return /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1] ?? null
}

// The code tells the app to show its login screen: other routes use 401 too.
const LOGIN_NEEDED = { error: 'Please log in', code: 'login_needed' }

// Works out who is sending the request, before anything else is read from it.
async function checkLogin(request, reply) {
  // Unknown addresses have no route and get their normal 404.
  if (request.is404 || PUBLIC_ROUTES.has(request.routeOptions.url)) return
  // An Authorization header that isn't a valid token is refused instead of
  // being treated as no login at all.
  if (request.headers.authorization) {
    const token = getToken(request)
    request.session = token && accounts.findSession(token)
  }
  if (!request.session && (accounts.LOGIN_REQUIRED || request.headers.authorization)) {
    return reply.code(401).send(LOGIN_NEEDED)
  }
}

// Keeps a logged-in user to their own data, for every route at once. Routes
// take the user from `user_id` (and use user 1 without it), so it's always set
// here to the logged-in one.
async function limitToOwnData(request, reply) {
  if (!request.session) return
  const userId = request.session.user_id
  // An array is an object too, and a JSON body can also be just a number.
  if (request.method !== 'GET' && (typeof request.body !== 'object' || request.body === null)) request.body = {}

  for (const source of [request.query, request.body]) {
    if (!source) continue
    if (source.user_id !== undefined && source.user_id !== null && Number(source.user_id) !== userId) {
      return reply.code(403).send({ error: "That is another user's data" })
    }
    source.user_id = userId
  }

  // Every route with an :id is about one exercise.
  if (request.params.id !== undefined) {
    const exercise = db.prepare('SELECT user_id FROM exercises WHERE id = ?').get(request.params.id)
    if (exercise?.user_id !== userId) return reply.code(404).send({ error: 'Exercise not found' })
  }
}

function requestAuth(fastify, options, done) {
  fastify.decorateRequest('session', null)
  fastify.addHook('onRequest', checkLogin)
  fastify.addHook('preHandler', limitToOwnData)

  fastify.get('/api/auth/config', async () => ({
    google_client_id: accounts.GOOGLE_CLIENT_ID,
    login_required: accounts.LOGIN_REQUIRED,
  }))

  fastify.post('/api/auth/google', async (request, reply) => {
    try {
      return await accounts.logInWithGoogle(request.body?.code)
    } catch (err) {
      if (!(err instanceof accounts.LoginError)) {
        logError('POST /api/auth/google', err)
        return reply.code(500).send({ error: 'Login failed' })
      }
      logWarn(`Login refused: ${err.message}`)
      return reply.code(err.statusCode).send({ error: err.message, refused_email: err.refusedEmail })
    }
  })

  fastify.get('/api/auth/me', async (request, reply) => {
    if (!request.session) return reply.code(401).send(LOGIN_NEEDED)
    return accounts.describeUser(request.session.user_id)
  })

  fastify.post('/api/auth/logout', async (request, reply) => {
    if (request.session) accounts.endSession(request.session.id)
    return reply.code(204).send()
  })

  done()
}
// Without this, Fastify would apply the checks above only to routes added in
// this file.
requestAuth[Symbol.for('skip-override')] = true

module.exports = { requestAuth }
