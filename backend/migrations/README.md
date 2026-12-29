# Database migrations

Changes to existing data (and schema changes) that must happen once on every
database. The backend runs the pending ones on startup.

Name each file `NNN-short-name.js`, numbered in order:

```js
module.exports.up = (db) => {
  const { changes } = db.prepare('UPDATE workout_log SET frozen = 0 WHERE frozen IS NULL').run()
  return `${changes} rows updated` // optional, shown in the startup log
}
```

- `up` must be synchronous. Don't write `BEGIN` or `COMMIT`; each migration
  already runs in a transaction.
- Never edit, renumber or delete a migration that has run somewhere. Add a new one.
- The database is backed up to `backend/data/backups/pre-migration-*.db` before
  pending migrations run.
