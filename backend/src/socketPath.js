const crypto = require('node:crypto')
const path = require('node:path')

// Where the server listens for the `gymbuddy` command. Shared by both sides,
// and loads nothing else, so the command doesn't open the database.
// Windows has named pipes instead of socket files; the hash keeps two copies
// of the project apart.
const DATA_DIR = path.join(__dirname, '..', 'data')

module.exports = process.platform === 'win32'
  ? `\\\\.\\pipe\\gymbuddy-${crypto.createHash('sha256').update(DATA_DIR.toLowerCase()).digest('hex').slice(0, 12)}`
  : path.join(DATA_DIR, 'gymbuddy.sock')
