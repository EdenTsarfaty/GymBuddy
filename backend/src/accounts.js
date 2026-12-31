const crypto = require('node:crypto')
const { createRemoteJWKSet, jwtVerify } = require('jose')
const db = require('./db')
const { inTransaction, insertUser, makeUniqueName } = require('./users')

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID?.trim() || null
const LOGIN_REQUIRED = process.env.REQUIRE_LOGIN?.trim().toLowerCase() === 'true'

// Fetched when first needed, then cached and refreshed as Google rotates them.
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))

const DAY_MS = 24 * 60 * 60 * 1000
// A device that isn't used for this long has to log in again.
const SESSION_IDLE_MS = 180 * DAY_MS

// A login that was refused, with the status and message the app gets.
class LoginError extends Error {
  constructor(statusCode, message) {
    super(message)
    this.statusCode = statusCode
  }
}

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex')

// Checks that Google signed this for GymBuddy and that it's still valid.
async function verifyGoogleCredential(credential) {
  if (!GOOGLE_CLIENT_ID) throw new LoginError(503, 'Google login is not set up on this server')
  if (typeof credential !== 'string' || !credential) throw new LoginError(400, 'credential is required')
  let payload
  try {
    ({ payload } = await jwtVerify(credential, googleKeys, {
      algorithms: ['RS256'],
      audience: GOOGLE_CLIENT_ID,
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      requiredClaims: ['sub', 'email', 'exp'],
      clockTolerance: 60,
    }))
  } catch (err) {
    if (/^ERR_(JWT|JWS|JWKS_NO_MATCHING_KEY|JOSE_ALG_NOT_ALLOWED)/.test(err.code ?? '')) {
      throw new LoginError(401, 'Google login failed, please try again')
    }
    // Google's keys couldn't be fetched.
    throw new LoginError(503, 'Could not reach Google to check the login')
  }
  if (payload.email_verified !== true) throw new LoginError(403, 'This Google account has no verified email')
  return payload
}

// The email only matters for the first login. After that the account belongs
// to one Google id, whatever email it has.
function findAccount({ sub, email }) {
  return db.prepare('SELECT * FROM accounts WHERE google_sub = ?').get(sub)
    ?? db.prepare('SELECT * FROM accounts WHERE email = ? AND google_sub IS NULL').get(email)
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url')
  const now = Date.now()
  db.prepare('DELETE FROM sessions WHERE last_used_at < ?').run(now - SESSION_IDLE_MS)
  db.prepare('INSERT INTO sessions (user_id, token_hash, created_at, last_used_at) VALUES (?, ?, ?, ?)')
    .run(userId, hashToken(token), now, now)
  return token
}

// Logs in with the credential of Google's sign-in button. Someone who was
// allowed in without a user gets a new one here.
async function logInWithGoogle(credential) {
  const google = await verifyGoogleCredential(credential)
  return inTransaction(() => {
    const account = findAccount(google)
    if (!account) throw new LoginError(403, `${google.email} is not allowed to use this server`)

    const userId = account.user_id ?? insertUser(makeUniqueName(google.name || google.email.split('@')[0]))
    db.prepare('UPDATE accounts SET user_id = ?, google_sub = ?, picture = ?, last_login_at = ? WHERE id = ?')
      .run(userId, google.sub, google.picture ?? null, Date.now(), account.id)
    return { token: createSession(userId), ...describeUser(userId) }
  })
}

function describeUser(userId) {
  const user = db.prepare('SELECT id, name FROM users WHERE id = ?').get(userId)
  const account = db.prepare('SELECT email, picture FROM accounts WHERE user_id = ?').get(userId)
  return { user, email: account?.email ?? null, picture: account?.picture ?? null }
}

// The session a request's token belongs to, or null if it isn't valid.
function findSession(token) {
  const session = db.prepare('SELECT id, user_id, last_used_at FROM sessions WHERE token_hash = ?').get(hashToken(token))
  if (!session) return null
  const idle = Date.now() - session.last_used_at
  if (idle > SESSION_IDLE_MS) {
    endSession(session.id)
    return null
  }
  // Once a day is accurate enough, and saves a write on every request.
  if (idle > DAY_MS) db.prepare('UPDATE sessions SET last_used_at = ? WHERE id = ?').run(Date.now(), session.id)
  return session
}

function endSession(id) {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(id)
}

const findByEmail = (email) => db.prepare('SELECT * FROM accounts WHERE email = ?').get(email)
const findByUser = (userId) => db.prepare('SELECT * FROM accounts WHERE user_id = ?').get(userId)

function allowEmail(email) {
  db.prepare('INSERT INTO accounts (email, created_at) VALUES (?, ?)').run(email, Date.now())
}

function linkEmail(userId, email) {
  db.prepare(
    `INSERT INTO accounts (email, user_id, created_at) VALUES (?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET user_id = excluded.user_id`,
  ).run(email, userId, Date.now())
}

// Takes away an email's access and logs out its devices. The user's data stays.
function unlinkEmail(account) {
  inTransaction(() => {
    db.prepare('DELETE FROM accounts WHERE id = ?').run(account.id)
    if (account.user_id !== null) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(account.user_id)
  })
}

module.exports = {
  GOOGLE_CLIENT_ID,
  LOGIN_REQUIRED,
  LoginError,
  logInWithGoogle,
  describeUser,
  findSession,
  endSession,
  findByEmail,
  findByUser,
  allowEmail,
  linkEmail,
  unlinkEmail,
}
