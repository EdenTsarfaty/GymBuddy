// The protein reminder can follow a weekly schedule instead of a finished
// workout. Everyone starts on 'after_workout', which is how it worked before.
module.exports.up = (db) => {
  db.exec("ALTER TABLE user_profile ADD COLUMN protein_reminder_mode TEXT NOT NULL DEFAULT 'after_workout'")
  // JSON list of weekday names.
  db.exec(`ALTER TABLE user_profile ADD COLUMN protein_reminder_days TEXT NOT NULL
    DEFAULT '["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"]'`)
  db.exec("ALTER TABLE user_profile ADD COLUMN protein_reminder_time TEXT NOT NULL DEFAULT '12:00'")
  // The last day the schedule was dealt with, so it sends once a day at most.
  db.exec('ALTER TABLE user_profile ADD COLUMN last_protein_reminder_date TEXT')
}
