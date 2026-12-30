// When a saved exercise was last seen on no day at all (ms), or null while it's
// in use. src/exerciseSweep.js keeps it up to date and removes the ones left
// unused for a year.
module.exports.up = (db) => {
  db.exec('ALTER TABLE saved_exercises ADD COLUMN unused_since INTEGER')
}
