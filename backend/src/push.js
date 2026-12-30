const webpush = require('web-push')
const db = require('./db')
const streak = require('./streak')
const { logInfo, logError } = require('./logger')

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY
const VAPID_SUBJECT = process.env.VAPID_SUBJECT

const pushEnabled = Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT)
if (pushEnabled) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
} else {
  logInfo('Push: VAPID keys not configured — push notifications disabled')
}

function saveSubscription(userId, subscription) {
  const { endpoint, keys } = subscription
  db.prepare(
    'INSERT OR REPLACE INTO push_subscriptions (user_id, endpoint, keys) VALUES (?, ?, ?)',
  ).run(userId, endpoint, JSON.stringify(keys))
}

function removeSubscription(userId, endpoint) {
  db.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').run(userId, endpoint)
}

function getSubscriptionRow(userId, endpoint) {
  return db.prepare('SELECT endpoint, keys FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').get(userId, endpoint)
}

function isRegistered(userId, endpoint) {
  return Boolean(getSubscriptionRow(userId, endpoint))
}

// Resolves to whether the push service accepted it.
async function sendToSubscription(userId, row, payload) {
  const subscription = { endpoint: row.endpoint, keys: JSON.parse(row.keys) }
  try {
    await webpush.sendNotification(subscription, JSON.stringify(payload))
    return true
  } catch (err) {
    // 404/410 mean the browser dropped this subscription — stop targeting it.
    if (err.statusCode === 404 || err.statusCode === 410) {
      removeSubscription(userId, row.endpoint)
    } else {
      logError('push.sendToSubscription', err)
    }
    return false
  }
}

async function sendToUser(userId, payload) {
  if (!pushEnabled) return
  const rows = db.prepare('SELECT endpoint, keys FROM push_subscriptions WHERE user_id = ?').all(userId)
  const results = await Promise.all(rows.map((row) => sendToSubscription(userId, row, payload)))
  logInfo(`Push: "${payload.title}" for user ${userId} sent to ${results.filter(Boolean).length} of ${rows.length} devices`)
}

async function sendTest(userId, endpoint) {
  const row = getSubscriptionRow(userId, endpoint)
  if (!pushEnabled || !row) return false
  return sendToSubscription(userId, row, {
    title: 'Test notification',
    body: 'Notifications work on this device.',
  })
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

function currentHHMM() {
  const now = new Date()
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`
}

const WORKOUT_REMINDER_MESSAGES = [
  "Today's a workout day — make it count!",
  "Small steps, big gains — today's workout is on the schedule.",
  'You showed up before — show up again today!',
  "Consistency builds champions. Today's your day!",
  "Every workout adds up. Today's one worth showing up for.",
  "Don't forget today's workout — future you will say thanks.",
  "Your workout's on the calendar. Let's make it happen!",
]

const PROTEIN_AFTER_WORKOUT_MESSAGES = [
  'Muscles repair with protein — refuel and lock in those gains!',
  'That workout deserves a protein reward — go refuel!',
  'Recovery starts now. Grab some protein!',
  "Don't let today's effort go to waste — protein time!",
  'Your muscles are calling for protein after that workout.',
  'Great workout! Now give your body the protein it needs to recover.',
  'Give your muscles the protein boost they earned.',
]

const PROTEIN_SCHEDULE_MESSAGES = [
  'Time for some protein. A shake or a snack both count!',
  "Had your protein yet? Now's a good time.",
  'Your daily protein is calling.',
  'Muscles are built between workouts too. Grab some protein!',
  'A little protein now, a stronger you later.',
  'Quick protein break: a shake, some yoghurt, anything goes.',
]

function randomFrom(list) {
  return list[Math.floor(Math.random() * list.length)]
}

// Runs every minute. Sends each user's workout-day reminder at most once per
// day, at or after their configured time-of-day — gated by
// last_workout_reminder_date (not an exact-minute match) so a brief server
// restart around the target time doesn't cause a missed day.
function checkWorkoutReminders() {
  if (!pushEnabled) return
  const nowHHMM = currentHHMM()
  const today = streak.todayISODate()
  const todayWeekday = streak.weekdayName(today)

  const users = db.prepare(
    "SELECT id, workout_reminder_time FROM user_profile WHERE workout_reminder = 1 AND (last_workout_reminder_date IS NULL OR last_workout_reminder_date != ?)",
  ).all(today)

  for (const user of users) {
    const targetTime = user.workout_reminder_time || '08:00'
    if (nowHHMM < targetTime) continue

    const scheduledDays = streak.getScheduledWeekdays(user.id)
    if (!scheduledDays.has(todayWeekday)) continue

    db.prepare('UPDATE user_profile SET last_workout_reminder_date = ? WHERE id = ?').run(today, user.id)
    sendToUser(user.id, {
      title: 'Workout day',
      body: randomFrom(WORKOUT_REMINDER_MESSAGES),
    }).catch((err) => logError('push.checkWorkoutReminders', err))
  }
}

// Called right when a workout is marked performed "now" (not a backfill).
// Schedules a one-off protein reminder `delayMinutes` from now, picked up by
// checkProteinReminders below.
function scheduleProteinReminder(userId, delayMinutes) {
  const sendAt = new Date(Date.now() + delayMinutes * 60 * 1000).toISOString()
  db.prepare('UPDATE user_profile SET protein_reminder_pending_at = ? WHERE id = ?').run(sendAt, userId)
}

// Runs every minute. Sends and clears any protein reminder whose scheduled
// time has passed — a plain "is it due yet" poll rather than a real timer, so
// it survives server restarts between scheduling and send time.
function checkProteinReminders() {
  if (!pushEnabled) return
  const nowISO = new Date().toISOString()

  const users = db.prepare(
    'SELECT id FROM user_profile WHERE protein_reminder_pending_at IS NOT NULL AND protein_reminder_pending_at <= ?',
  ).all(nowISO)

  for (const user of users) {
    db.prepare('UPDATE user_profile SET protein_reminder_pending_at = NULL WHERE id = ?').run(user.id)
    sendToUser(user.id, {
      title: 'Protein time',
      body: randomFrom(PROTEIN_AFTER_WORKOUT_MESSAGES),
    }).catch((err) => logError('push.checkProteinReminders', err))
  }
}

// Call when the schedule changes. If its time has already passed today, it
// starts on the next chosen day instead of sending right away; otherwise
// today's is still to come, even if one was sent before the change.
function restartProteinSchedule(userId, time) {
  const lastDate = currentHHMM() >= time ? streak.todayISODate() : null
  db.prepare('UPDATE user_profile SET last_protein_reminder_date = ? WHERE id = ?').run(lastDate, userId)
}

// Runs every minute. The weekly schedule's version of the protein reminder:
// once on each chosen day, at or after the chosen time (see
// checkWorkoutReminders for why it isn't an exact match).
function checkProteinSchedules() {
  if (!pushEnabled) return
  const nowHHMM = currentHHMM()
  const today = streak.todayISODate()
  const todayWeekday = streak.weekdayName(today)

  const users = db.prepare(
    `SELECT id, protein_reminder_days, protein_reminder_time FROM user_profile
     WHERE protein_reminder = 1 AND protein_reminder_mode = 'schedule'
       AND (last_protein_reminder_date IS NULL OR last_protein_reminder_date != ?)`,
  ).all(today)

  for (const user of users) {
    if (nowHHMM < user.protein_reminder_time) continue
    if (!JSON.parse(user.protein_reminder_days).includes(todayWeekday)) continue

    db.prepare('UPDATE user_profile SET last_protein_reminder_date = ? WHERE id = ?').run(today, user.id)
    sendToUser(user.id, {
      title: 'Protein time',
      body: randomFrom(PROTEIN_SCHEDULE_MESSAGES),
    }).catch((err) => logError('push.checkProteinSchedules', err))
  }
}

function startScheduler() {
  function checkAll() {
    checkWorkoutReminders()
    checkProteinReminders()
    checkProteinSchedules()
  }
  // Timed to the start of each minute rather than a minute after startup, so a
  // reminder isn't up to a minute late.
  function scheduleNext() {
    setTimeout(() => {
      scheduleNext()
      checkAll()
    }, 60 * 1000 - (Date.now() % (60 * 1000)))
  }
  checkAll()
  scheduleNext()
}

module.exports = {
  saveSubscription,
  removeSubscription,
  isRegistered,
  sendToUser,
  sendTest,
  scheduleProteinReminder,
  restartProteinSchedule,
  checkProteinSchedules,
  startScheduler,
  pushEnabled,
  VAPID_PUBLIC_KEY,
}
