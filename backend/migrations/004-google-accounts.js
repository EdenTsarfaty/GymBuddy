// Google login. An account is an email that may log in, and the user it opens.
module.exports.up = (db) => {
  // user_id is empty for someone who was allowed in but hasn't logged in yet.
  // google_sub is Google's permanent id for the person, saved at their first
  // login. From then on it's what identifies them, since an email can change.
  db.exec(`
    CREATE TABLE accounts (
      id            INTEGER PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
      user_id       INTEGER UNIQUE,
      google_sub    TEXT UNIQUE,
      picture       TEXT,
      created_at    INTEGER NOT NULL,
      last_login_at INTEGER
    )
  `)
  // One row per logged-in device. Only a hash of its token is kept, so a copy
  // of the database can't be used to log in.
  db.exec(`
    CREATE TABLE sessions (
      id           INTEGER PRIMARY KEY,
      user_id      INTEGER NOT NULL,
      token_hash   TEXT NOT NULL UNIQUE,
      created_at   INTEGER NOT NULL,
      last_used_at INTEGER NOT NULL
    )
  `)
}
