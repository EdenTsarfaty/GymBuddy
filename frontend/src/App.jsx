import { useEffect, useMemo, useRef, useState } from 'react'
import ChatView from './components/ChatView'
import TimerView from './components/TimerView'
import WorkoutCard from './components/WorkoutCard'
import HistoryWorkoutCard from './components/HistoryWorkoutCard'
import Logo from './components/Logo'
import SettingsPage from './components/SettingsPage'
import SettingsWide from './components/SettingsWide'
import OfflineIcon from './components/icons/OfflineIcon'
import ChevronDownIcon from './components/icons/ChevronDownIcon'
import ChevronLeftIcon from './components/icons/ChevronLeftIcon'
import GearIcon from './components/icons/GearIcon'
import FlameIcon from './components/icons/FlameIcon'
import MusicProviderIcon from './components/icons/MusicProviderIcon'
import MusicProviderPanel from './components/MusicProviderPanel'
import WorkoutCompleteCelebration from './components/WorkoutCompleteCelebration'
import PlugOffIcon from './components/icons/PlugOffIcon'
import PlanGeneratingOverlay from './components/PlanGeneratingOverlay'
import RegeneratePlanModal from './components/RegeneratePlanModal'
import { createPictureFinder } from './exercisePicture'
import EditPlanView from './components/EditPlanView'
import WorkoutProfilePage from './components/WorkoutProfilePage'
import StreakFreezeNotice from './components/StreakFreezeNotice'
import ZzzIcon from './components/icons/ZzzIcon'
import CheckAllIcon from './components/icons/CheckAllIcon'
import CompleteIcon from './components/icons/CompleteIcon'
import UncompleteIcon from './components/icons/UncompleteIcon'
import PlayIcon from './components/icons/PlayIcon'
import PauseIcon from './components/icons/PauseIcon'
import { useWorkoutTimer } from './useWorkoutTimer'
import UndoIcon from './components/icons/UndoIcon'
import ResetIcon from './components/icons/ResetIcon'
import { cardioIconFor } from './components/icons/cardioIcons'
import HomeBanner from './components/HomeBanner'
import WeekRow from './components/WeekRow'
import PlayView from './components/PlayView'
import PlayStrip from './components/PlayStrip'
import CardioStrip from './components/CardioStrip'
import DayMuscles from './components/DayMuscles'
import MusicShelf from './components/MusicShelf'
import UserMenu from './components/UserMenu'
import { describePlan } from './settingsText'
import { useIsWide } from './useIsWide'
import LogSessionSheet from './components/LogSessionSheet'
import { apiFetch, isSavedCopy } from './apiFetch'
import { checkServer, setServerReachable } from './serverStatus'
import { CURRENT_USER_STORAGE_KEY } from './login'
import { THEME_MODE_STORAGE_KEY, getInitialThemeMode, resolveTheme } from './theme'
import { meowifyDocument } from './meowify'
import { applyServerCard, isSameExercise, updateShared } from './sharedExercise'
import { useRegisterSW } from 'virtual:pwa-register/react'
import './App.css'
import './HomeWide.css'

const APP_VERSION = 'RC 0.11.0'
// Vertical slots for the nyan-cat-crossing easter egg (see the spawn effect
// near handleLogoTap) — a new cat claims a random *free* slot (with a bit
// of jitter added on top so it's not perfectly on the gridline) and holds
// it until it finishes crossing, which is what keeps simultaneous cats from
// ever sharing a vertical band.
const NYAN_CAT_SLOT_PERCENTS = [10, 26, 42, 58, 74, 90]
const NYAN_CAT_SPAWN_INTERVAL_MS = 8000
const BEGINNER_MODE_STORAGE_KEY = 'gymbuddy-beginner-mode'
const MUSIC_PROVIDER_STORAGE_KEY = 'gymbuddy-music-provider'
const PENDING_EDITS_STORAGE_KEY = 'gymbuddy-pending-edits'
const PENDING_CARDIO_STORAGE_KEY = 'gymbuddy-pending-cardio'
const STREAK_FREEZE_SUSPEND_STORAGE_KEY = 'gymbuddy-streak-freeze-suspended-until'
const LAST_COMPLETION_BATCH_STORAGE_KEY = 'gymbuddy-last-completion-batch'
const STREAK_FREEZE_SUSPEND_MS = 3 * 60 * 60 * 1000
const REPORT_BUG_URL = `https://t.me/Azsper?text=${encodeURIComponent('Hey! I found a bug in GymBuddy — ')}`

const CATEGORY_ORDER = { warm_up: 0, stretch: 2 }
function categoryRank(category) {
  return CATEGORY_ORDER[category] ?? 1
}

const today = new Date().toLocaleDateString(undefined, { weekday: 'long' })

// Kept in sync by hand with the backend's own copy (backend/src/server.js)
// and EditPlanView's — no shared package between them, same as WEEKDAYS
// elsewhere in this codebase.
// Mainly worked muscles, for desktop's body figure.
const CARDIO_MUSCLES = {
  swimming: ['upper-back', 'deltoids', 'triceps', 'chest', 'abs', 'gluteal'],
  jogging: ['quadriceps', 'hamstring', 'calves', 'gluteal'],
  cycling: ['quadriceps', 'hamstring', 'calves', 'gluteal'],
  climbing: ['forearm', 'biceps', 'upper-back', 'deltoids', 'abs'],
  rowing: ['upper-back', 'biceps', 'quadriceps', 'hamstring', 'abs'],
  hiking: ['quadriceps', 'calves', 'gluteal', 'hamstring'],
}
const CARDIO_TYPES = {
  swimming: 'Swimming',
  jogging: 'Jogging',
  cycling: 'Cycling',
  climbing: 'Indoor Climbing',
  rowing: 'Rowing',
  hiking: 'Hiking',
}

const WORKOUT_COMPLETE_MESSAGES = [
  'What a king!',
  'Good job!',
  'Nicely done!',
  'Crushed it!',
  'Beast mode!',
  'You showed up!',
  'Locked in!',
]

function getFirstDayOfWeek() {
  try {
    const locale = new Intl.Locale(navigator.language)
    if (typeof locale.getWeekInfo === 'function') {
      return locale.getWeekInfo().firstDay
    }
  } catch {
    // Intl.Locale / getWeekInfo unsupported in this browser
  }
  return 1 // ISO default: Monday
}

function getOrderedWeekdays() {
  const firstDay = getFirstDayOfWeek() // 1 = Monday ... 7 = Sunday
  const referenceMonday = new Date(2024, 0, 1) // a known Monday
  return Array.from({ length: 7 }, (_, i) => {
    const offset = (firstDay - 1 + i) % 7
    const date = new Date(referenceMonday)
    date.setDate(referenceMonday.getDate() + offset)
    return date.toLocaleDateString(undefined, { weekday: 'long' })
  })
}

const weekdays = getOrderedWeekdays()

// Weeks of 7 cells for the given month, padded with `null` for the leading/
// trailing days that belong to adjacent months (left blank, not rendered as
// clickable adjacent-month dates — see the month-view plan for why).
function getMonthGridWeeks(monthDate) {
  const firstDay = getFirstDayOfWeek() // 1 = Monday ... 7 = Sunday
  const year = monthDate.getFullYear()
  const month = monthDate.getMonth()
  const firstOfMonth = new Date(year, month, 1)
  const jsWeekday = firstOfMonth.getDay() // 0 = Sunday ... 6 = Saturday
  const ordinalWeekday = jsWeekday === 0 ? 7 : jsWeekday // 1 = Monday ... 7 = Sunday
  const leadingBlanks = (ordinalWeekday - firstDay + 7) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const cells = Array(leadingBlanks).fill(null)
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ date: new Date(year, month, day), day })
  }
  while (cells.length % 7 !== 0) cells.push(null)

  const weeks = []
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7))
  }
  return weeks
}

function toISODate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function addDaysISO(dateStr, days) {
  const date = new Date(`${dateStr}T00:00:00`)
  date.setDate(date.getDate() + days)
  return toISODate(date)
}

function weekdayNameFromISO(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long' })
}

function formatHistoryDate(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

// Used by the "View <date>" link into a recorded workout — built from three
// separate toLocaleDateString calls rather than one call with all three
// options, since a locale's own weekday/day/month ordering (e.g. "Sat,
// Sep 12" in en-US) wouldn't reliably come out as weekday-day-month.
function formatRecordedWorkoutDate(dateStr) {
  const date = new Date(`${dateStr}T00:00:00`)
  const weekday = date.toLocaleDateString(undefined, { weekday: 'short' })
  const day = date.toLocaleDateString(undefined, { day: 'numeric' })
  const month = date.toLocaleDateString(undefined, { month: 'short' })
  return `${weekday} ${day} ${month}`
}

// The most recent date (today or earlier, within the last 6 days) whose
// weekday name is `day` — used by the weekday picker to resolve "Monday" to
// an actual calendar date so it can decide whether that's today (live plan)
// or already passed (history).
function mostRecentOccurrenceISO(day, todayISO) {
  const todayIdx = weekdays.indexOf(weekdayNameFromISO(todayISO))
  const dayIdx = weekdays.indexOf(day)
  const diff = (todayIdx - dayIdx + 7) % 7
  return addDaysISO(todayISO, -diff)
}

// The date this current calendar week started on (locale's first day of
// week, same convention getOrderedWeekdays uses for the tab order) — the
// boundary for "preceding today" in the weekday picker. Deliberately not
// just "occurrence < today": mostRecentOccurrenceISO wraps a day that's
// later in the week (e.g. Friday, with today Thursday) around to last
// week's date, which is technically before today but isn't this week —
// that tab should read as "hasn't happened yet", not offer last week's
// history.
function startOfWeekISO(todayISO) {
  const date = new Date(`${todayISO}T00:00:00`)
  // Same first-day-of-week convention as getOrderedWeekdays, so the button's
  // week boundary always matches whatever week is actually on screen in the
  // tabs. If today happens to be the locale's first day of the week, that
  // correctly means no earlier day exists yet this week — not a bug.
  const firstDayJs = getFirstDayOfWeek() % 7 // 1..7 (Mon..Sun) -> JS's 1..6,0
  const daysSinceStart = (date.getDay() - firstDayJs + 7) % 7
  return addDaysISO(todayISO, -daysSinceStart)
}

// Next date after `dateStr` whose weekday is in `scheduledDays` — mirrors the
// backend's grace-window boundary (backend/src/streak.js) so a missed day only
// reads as "missed" once its grace window has actually closed.
function nextScheduledDateAfter(dateStr, scheduledDays) {
  let cursor = dateStr
  for (let i = 0; i < 14; i++) {
    cursor = addDaysISO(cursor, 1)
    if (scheduledDays.has(weekdayNameFromISO(cursor))) return cursor
  }
  return null
}

// Maps ISO date -> 'green' (performed, on time or late) | 'turquoise' (same, but
// the day was a cardio day when it was done — read off the row's own snapshot,
// not today's day_plans) | 'orange' (grace-period trail between a missed
// scheduled day and its late completion) | 'red' (missed, grace window closed,
// never performed). Dates absent from the map get no dot.
function buildWorkoutIndicators(workoutLog, scheduledDays, todayStr, protectedDates) {
  const map = new Map()

  for (const row of workoutLog) {
    if (row.performed_date) map.set(row.performed_date, row.cardio_type ? 'turquoise' : 'green')
  }

  for (const row of workoutLog) {
    if (row.performed_date && row.performed_date !== row.scheduled_date) {
      let cursor = row.scheduled_date
      while (cursor < row.performed_date) {
        if (!map.has(cursor)) map.set(cursor, 'orange')
        cursor = addDaysISO(cursor, 1)
      }
    } else if (!row.performed_date) {
      // Mirrors recomputeStreak's own freeze check (backend/src/streak.js) —
      // a missed date the streak freeze covers never breaks the streak, so
      // it's shown as saved rather than orange/red. protectedDates comes
      // straight from workout_log's own `frozen` column (durable per row,
      // same as performed_date), not a live from/until comparison — a date
      // stays protected even after a later freeze reactivation overwrites
      // the current window.
      if (protectedDates.has(row.scheduled_date)) {
        if (!map.has(row.scheduled_date)) map.set(row.scheduled_date, 'purple')
        continue
      }
      const nextDate = nextScheduledDateAfter(row.scheduled_date, scheduledDays)
      if (nextDate && todayStr >= nextDate) {
        if (!map.has(row.scheduled_date)) map.set(row.scheduled_date, 'red')
      } else {
        // Grace window still open — trail orange from the scheduled day through
        // yesterday. Today itself stays undecided (no dot) since it could still
        // be completed before the day is over.
        let cursor = row.scheduled_date
        while (cursor < todayStr) {
          if (!map.has(cursor)) map.set(cursor, 'orange')
          cursor = addDaysISO(cursor, 1)
        }
      }
    }
  }

  return map
}

// The undo button's record of the last completion (which exercise ids that
// press or swipe flipped, and the date it counted toward) — kept in
// localStorage per user so Undo still works after a reload. localStorage has
// no expiry of its own, so the end-of-day limit is enforced here: an entry
// saved on an earlier date is deleted the next time it's read.
// 754000 -> "12:34", 3912000 -> "1:05:12".
function formatTimerReadout(ms) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

// 2700 -> "45 min", 3900 -> "1 hr 5 min", 40 -> "40 sec".
function formatSessionDuration(seconds) {
  if (seconds < 60) return `${seconds} sec`
  const totalMin = Math.round(seconds / 60)
  if (totalMin < 60) return `${totalMin} min`
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return m > 0 ? `${h} hr ${m} min` : `${h} hr`
}

// The readout line between the activity name and the buttons. It's always
// mounted and opens/closes by animating its height (and fading), so starting
// the timer eases the buttons down instead of snapping them. `text` is empty
// when nothing should show; the last non-empty text is kept while it closes,
// so it doesn't blank out mid-fade.
function CardioTimerSlot({ text, paused }) {
  const lastTextRef = useRef(text)
  if (text) lastTextRef.current = text
  return (
    <div className={`cardio-activity-timer-slot ${text ? 'is-open' : ''}`} aria-hidden={!text}>
      <div className="cardio-activity-timer-slot-inner">
        <span className={`cardio-activity-timer ${paused ? 'is-paused' : ''}`}>
          {text || lastTextRef.current}
          {paused && <span className="cardio-activity-timer-note">Paused</span>}
        </span>
      </div>
    </div>
  )
}

// Circumference of the progress ring's r=60 circle (see the SVG in the
// cardio card).
const CARDIO_RING_CIRCUMFERENCE = 2 * Math.PI * 60

// Cardio state waiting to reach the server, one entry per scheduled date:
// { done, session } where `session` follows the same tri-state the
// cardio-done endpoint takes (undefined = leave the stored one alone, null =
// clear it, object = replace it). Latest state wins, so a new tap folds into
// whatever is already pending for that date instead of queuing a second
// request. Lives in localStorage so it survives a reload while offline.
function readPendingCardio(userId) {
  try {
    const raw = localStorage.getItem(`${PENDING_CARDIO_STORAGE_KEY}-${userId}`)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch { return {} }
}

function writePendingCardio(userId, map) {
  try {
    const key = `${PENDING_CARDIO_STORAGE_KEY}-${userId}`
    if (Object.keys(map).length === 0) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(map))
  } catch {}
}

function sessionFromLogRow(row) {
  if (!row || (row.workout_started_at == null && row.workout_duration_sec == null)) return null
  return {
    started_at: row.workout_started_at,
    ended_at: row.workout_ended_at,
    utc_offset_min: row.workout_utc_offset_min,
    duration_sec: row.workout_duration_sec,
  }
}

function readStoredCompletionBatch(userId) {
  const key = `${LAST_COMPLETION_BATCH_STORAGE_KEY}-${userId}`
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const stored = JSON.parse(raw)
    if (stored?.savedOn !== toISODate(new Date()) || !Array.isArray(stored.ids) || !stored.scheduledDate) {
      localStorage.removeItem(key)
      return null
    }
    return { ids: stored.ids, scheduledDate: stored.scheduledDate }
  } catch {
    return null
  }
}

function writeStoredCompletionBatch(userId, batch) {
  const key = `${LAST_COMPLETION_BATCH_STORAGE_KEY}-${userId}`
  try {
    if (batch) localStorage.setItem(key, JSON.stringify({ ...batch, savedOn: toISODate(new Date()) }))
    else localStorage.removeItem(key)
  } catch {}
}

function getInitialBeginnerMode() {
  return localStorage.getItem(BEGINNER_MODE_STORAGE_KEY) === 'true'
}

function getInitialMusicProvider() {
  return localStorage.getItem(MUSIC_PROVIDER_STORAGE_KEY) || 'none'
}

// `login` is null when the server has no login, and then any user can be picked.
// Logging out then only goes back to the login screen.
function App({ login, onLogOut }) {
  const [view, setView] = useState('home')
  const [themeMode, setThemeMode] = useState(getInitialThemeMode)
  const [beginnerMode, setBeginnerMode] = useState(getInitialBeginnerMode)
  const [musicProvider, setMusicProvider] = useState(getInitialMusicProvider)
  const [resolvedTheme, setResolvedTheme] = useState(() => resolveTheme(getInitialThemeMode()))
  const [users, setUsers] = useState(() => (login ? [login.user] : []))
  const [currentUser, setCurrentUser] = useState(login?.user ?? null)
  const currentUserId = currentUser?.id
  const [allExercises, setAllExercises] = useState([])
  const [completedExerciseIds, setCompletedExerciseIds] = useState(() => new Set())
  // exercise id -> { completed, date, savedAt }, for what was checked off or
  // unchecked here. savedAt is when the server confirmed it, null until then.
  const completionChangesRef = useRef(new Map())
  const [cascadeToken, setCascadeToken] = useState(0)
  // Remembers just the last completion (whichever exercise ids the last cascade
  // press or finishing swipe actually flipped) so the undo button can target
  // only that action. Mirrored into localStorage (see rememberCompletionBatch)
  // so it survives a reload, but only until the end of the day. The button
  // itself hides the moment anything is unchecked, since "all complete" stops
  // being true.
  const [lastCompletionBatch, setLastCompletionBatch] = useState(null)
  const preCompletionSnapshotRef = useRef(new Set())
  // Snapshot taken the instant "Complete Workout" is clicked, before any of the
  // cascade's staggered per-card completions start — unlike preCompletionSnapshotRef
  // (which keeps re-snapshotting on every still-incomplete render and would end
  // up capturing only the second-to-last card), this one is frozen at the start
  // so the diff against it covers the whole cascade batch, not just the last card.
  const cascadeStartSnapshotRef = useRef(null)
  const [justRevertedIds, setJustRevertedIds] = useState(() => new Set())
  const [streakUndoTick, setStreakUndoTick] = useState(null)
  // A cardio day with zero stretches has no exercise to hang a completed-id
  // on, so "the whole day is done" needs its own flag rather than being
  // derived from completedExerciseIds like every other day — see the
  // completion effect below, which treats this exactly like "all exercises
  // complete" once it's true. Resets with the day so yesterday's cardio
  // day doesn't read as already-done today.
  const [cardioActivityCompleted, setCardioActivityCompleted] = useState(false)
  // The logged session behind that pill — { started_at, ended_at,
  // utc_offset_min, duration_sec } or null when it was just checked off.
  const [cardioSession, setCardioSession] = useState(null)
  // The "log your session" sheet, for completing cardio that was never timed.
  const [logSessionOpen, setLogSessionOpen] = useState(false)

  // Fires the per-exercise history record alongside the local toggle —
  // independent of the whole-day workout-log/complete call, which only fires
  // once every card in the day is done (see the effect below).
  function recordExerciseCompletion(id, completed) {
    if (!currentUser) return
    const endpoint = completed ? 'exercise-complete' : 'exercise-uncomplete'
    const change = { completed, date: toISODate(new Date()), savedAt: null }
    completionChangesRef.current.set(id, change)
    apiFetch(`/api/workout-log/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: currentUser.id, exercise_id: id }),
    })
      .then((res) => { if (res.ok) change.savedAt = Date.now() })
      .catch(() => {})
  }

  function toggleCompleted(id) {
    const wasCompleted = completedExerciseIds.has(id)
    // Un-completing while a stale non-zero cascadeToken lingers would replay
    // the whole cascade the next time this card remounts (e.g. leaving and
    // returning from Settings) — WorkoutCard's cascade effect only checks
    // "is cascadeToken truthy and am I not completed", it has no memory of
    // having already run for this token across a remount.
    if (wasCompleted) setCascadeToken(0)
    setCompletedExerciseIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    recordExerciseCompletion(id, !wasCompleted)
  }

  function markCompleted(id) {
    if (completedExerciseIds.has(id)) return
    setCompletedExerciseIds((current) => (current.has(id) ? current : new Set(current).add(id)))
    recordExerciseCompletion(id, true)
  }
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [serverDown, setServerDown] = useState(false)
  const [isOffline, setIsOffline] = useState(false)
  // needRefresh flips true once a new service worker has installed and is
  // waiting — registerType is 'prompt' (vite.config.js) specifically so
  // this doesn't auto-apply itself; updateServiceWorker() is what the
  // homescreen banner's action button calls. Without onRegisteredSW below,
  // the only thing that ever asks "is there a new service worker" is the
  // browser's own default behavior (page load/navigation, plus its own
  // internal ~daily check) — someone who leaves a tab open for a while
  // wouldn't see the banner until they happened to reload. Calling
  // registration.update() on an interval asks explicitly instead.
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(swScriptUrl, registration) {
      if (!registration) return
      setInterval(() => registration.update(), 60 * 60 * 1000)
    },
  })
  const isWide = useIsWide()
  const [monthOpen, setMonthOpen] = useState(false)
  const [legendOpen, setLegendOpen] = useState(false)
  // Lifted out of HomeBanner itself — App.jsx needs to know when the
  // banner minimizes so it can move it to a different spot in the page
  // (see the two <HomeBanner> call sites below).
  const [homeBannerMinimized, setHomeBannerMinimized] = useState(false)
  const [musicPanelOpen, setMusicPanelOpen] = useState(false)
  const [musicPanelRemoveMode, setMusicPanelRemoveMode] = useState(false)
  const [calendarMonth, setCalendarMonth] = useState(() => new Date())
  const [selectedDay, setSelectedDay] = useState(today)
  // Non-null when viewing a specific past date's frozen record instead of
  // the live plan for selectedDay — set by clicking a past date in month
  // view, or a weekday whose most recent occurrence this week has already
  // passed. Always null for today/future dates, which just show the live
  // plan as before.
  const [historyDate, setHistoryDate] = useState(null)
  const [historyEntries, setHistoryEntries] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [daysWithWorkouts, setDaysWithWorkouts] = useState(new Set())
  const [dayTitles, setDayTitles] = useState(new Map())
  // day -> cardio_type ('swimming', 'jogging', ...) or absent for a normal
  // day — kept separate from dayTitles (rather than folding cardio_type
  // into its value) so every existing dayTitles.get(day) read site (the
  // homescreen subtitle, day picker, Edit Plan header) keeps working
  // unchanged; only the places that actually need cardio-ness read this too.
  const [dayCardioTypes, setDayCardioTypes] = useState(new Map())
  // day -> planned minutes; absent = none set (see day_plans.planned_duration).
  const [dayPlannedDurations, setDayPlannedDurations] = useState(new Map())
  const [exercisesRefreshKey, setExercisesRefreshKey] = useState(0)
  // Whether the plan, the workout log and today's completed exercises on screen
  // are saved copies, loaded while the server was unreachable. They're then
  // loaded again as soon as the server is back.
  const isPlanSavedCopyRef = useRef(false)
  const isLogSavedCopyRef = useRef(false)
  const isTodaySavedCopyRef = useRef(false)
  const [todayRefreshKey, setTodayRefreshKey] = useState(0)
  // The same for the last two, but for the completion effect to wait for.
  const [isLogSavedCopy, setIsLogSavedCopy] = useState(false)
  const [isTodaySavedCopy, setIsTodaySavedCopy] = useState(false)
  // When the cardio pill was last changed here, and when a saved log was loaded.
  const cardioChangedAtRef = useRef(0)
  const logSavedCopyAtRef = useRef(0)
  const [workoutLog, setWorkoutLog] = useState([])
  const [userSex, setUserSex] = useState(null)
  const [workoutLogRefreshKey, setWorkoutLogRefreshKey] = useState(0)
  const [streak, setStreak] = useState({ current_streak: 0, longest_streak: 0, streak_freeze_until: null, streak_freeze_from: null, protected_dates: [] })
  const [freezeSuspendedUntil, setFreezeSuspendedUntil] = useState(0)
  // What the desktop's settings show. On the phone, 'freeze' flashes that row.
  const [settingsSection, setSettingsSection] = useState('profile')
  // Set by SettingsWide, to ask about unsaved notes before closing.
  const settingsGuardRef = useRef(null)
  const showFreezeScreen = !!streak.streak_freeze_until && Date.now() >= freezeSuspendedUntil
  const [celebration, setCelebration] = useState(null)
  const [flameAnimating, setFlameAnimating] = useState(false)
  const prevStreakRef = useRef(0)
  const flameTimeoutRef = useRef(null)
  const [pendingEdits, setPendingEdits] = useState(() => {
    try {
      const uid = Number(localStorage.getItem(CURRENT_USER_STORAGE_KEY))
      if (!uid) return new Map()
      const cached = localStorage.getItem(`${PENDING_EDITS_STORAGE_KEY}-${uid}`)
      return cached ? new Map(JSON.parse(cached)) : new Map()
    } catch { return new Map() }
  })
  const pendingEditsRef = useRef(pendingEdits)
  const currentUserRef = useRef(currentUser)
  const pageRef = useRef(null)
  const musicButtonRef = useRef(null)
  const musicPanelElRef = useRef(null)
  const musicLongPressTimerRef = useRef(null)
  const musicLongPressFiredRef = useRef(false)

  useEffect(() => {
    pendingEditsRef.current = pendingEdits
  }, [pendingEdits])

  useEffect(() => {
    currentUserRef.current = currentUser
  }, [currentUser])

  useEffect(() => {
    if (!currentUserId) return
    try {
      const cachedPending = localStorage.getItem(`${PENDING_EDITS_STORAGE_KEY}-${currentUserId}`)
      setPendingEdits(cachedPending ? new Map(JSON.parse(cachedPending)) : new Map())
    } catch {}
  }, [currentUserId])

  useEffect(() => {
    if (!currentUserId) return
    const stored = Number(localStorage.getItem(`${STREAK_FREEZE_SUSPEND_STORAGE_KEY}-${currentUserId}`))
    setFreezeSuspendedUntil(stored || 0)
  }, [currentUserId])

  // Restores the undo record for whichever user is active — this also
  // clears it on a user switch, so one user's last completion can't be
  // undone from another's screen.
  useEffect(() => {
    setLastCompletionBatch(currentUserId ? readStoredCompletionBatch(currentUserId) : null)
  }, [currentUserId])

  function rememberCompletionBatch(batch) {
    setLastCompletionBatch(batch)
    if (currentUser) writeStoredCompletionBatch(currentUser.id, batch)
  }

  function suspendStreakFreezeNotice() {
    const until = Date.now() + STREAK_FREEZE_SUSPEND_MS
    const uid = currentUserRef.current?.id
    if (uid) localStorage.setItem(`${STREAK_FREEZE_SUSPEND_STORAGE_KEY}-${uid}`, String(until))
    setFreezeSuspendedUntil(until)
  }

  function persistPending(map) {
    const uid = currentUserRef.current?.id
    if (!uid) return
    try { localStorage.setItem(`${PENDING_EDITS_STORAGE_KEY}-${uid}`, JSON.stringify([...map])) } catch {}
  }

  function flushPendingEdits() {
    for (const [id, { updates }] of pendingEditsRef.current) {
      apiFetch(`/api/exercises/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      })
        .then((res) => {
          if (!res.ok) throw new Error('Failed to save')
          setPendingEdits((current) => {
            if (!current.has(id)) return current
            const next = new Map(current)
            next.delete(id)
            persistPending(next)
            return next
          })
        })
        .catch(() => {})
    }
  }

  // A still-open missed workout — scheduled in the past, not performed, and its
  // grace window (up through the day before the next scheduled occurrence)
  // hasn't closed yet. Only relevant when today itself has nothing scheduled,
  // so there's an empty slot to surface it in instead of a blank "no workout".
  // Once it's done it stays there for the rest of today.
  const catchUp = useMemo(() => {
    if (daysWithWorkouts.has(today)) return null
    const todayISO = toISODate(new Date())
    return workoutLog.find((row) => {
      if (row.scheduled_date >= todayISO) return false
      if (row.performed_date) return row.performed_date === todayISO
      const nextDate = nextScheduledDateAfter(row.scheduled_date, daysWithWorkouts)
      return nextDate && todayISO < nextDate
    }) ?? null
  }, [workoutLog, daysWithWorkouts])

  const catchUpWeekday = catchUp ? weekdayNameFromISO(catchUp.scheduled_date) : null
  const isShowingCatchUp = !historyDate && selectedDay === today && !!catchUpWeekday
  // The day it was missed on then only shows the plan: it's done under today.
  const isCaughtUpToday = !historyDate && selectedDay === catchUpWeekday
  const effectiveDay = isShowingCatchUp ? catchUpWeekday : selectedDay
  const catchUpLabel = catchUpWeekday
    ? `${catchUpWeekday}${dayTitles.get(catchUpWeekday) ? ` — ${dayTitles.get(catchUpWeekday)}` : ''}`
    : ''

  // Week view now defaults to the plan for every day, including ones already
  // past — only the month calendar (selectMonthDay) jumps straight into
  // history. The gate is "resolves to a date within THIS week and before
  // today", not just "before today": mostRecentOccurrenceISO wraps a day
  // later in the week (e.g. Friday, with today Thursday) around to last
  // week's occurrence, which is technically before today but isn't what
  // "days preceding today" means for a still-upcoming tab — those should
  // just show the plan, no history link, same as today itself. historyDate
  // being set means the user's already followed that link, so there's
  // nothing to offer here.
  const todayISOForWeek = toISODate(new Date())
  const selectedOccurrenceISO = historyDate ? null : mostRecentOccurrenceISO(selectedDay, todayISOForWeek)
  const weekStartISO = startOfWeekISO(todayISOForWeek)
  const shownISO = historyDate ?? addDaysISO(weekStartISO, weekdays.indexOf(selectedDay))
  const canViewRecordedWorkout = !!selectedOccurrenceISO
    && selectedOccurrenceISO >= weekStartISO
    && selectedOccurrenceISO < todayISOForWeek

  // Priority-ordered — HomeBanner shows only the first non-dismissed entry,
  // so order here doubles as the actual priority. Offline first: it's
  // active app state that makes other information (like "update
  // available") momentarily irrelevant to act on anyway.
  const homeBannerMessages = useMemo(() => {
    const messages = []
    if (isOffline) {
      messages.push({
        id: 'offline',
        icon: <OfflineIcon size={20} />,
        title: 'Offline mode',
        body: 'Showing a cached version of your workout.\nEdits will sync once the app is open again with the server reachable.\nCheck - are both nodes powered on Tailscale?',
        dismissible: true,
      })
    }
    if (needRefresh) {
      messages.push({
        id: 'update-available',
        icon: <ResetIcon size={18} />,
        title: 'Update available',
        body: 'A new version of GymBuddy is ready.',
        dismissible: true,
        actions: [{ label: 'Update', onClick: () => updateServiceWorker(true) }],
      })
    }
    return messages
  }, [isOffline, needRefresh, updateServiceWorker])

  const exercises = useMemo(
    () => allExercises
      .filter((item) => item.day === effectiveDay)
      .sort((a, b) => categoryRank(a.category) - categoryRank(b.category)),
    [allExercises, effectiveDay],
  )
  const planDays = useMemo(() => describePlan({
    exercises: allExercises,
    titles: dayTitles,
    cardioNames: new Map([...dayCardioTypes].map(([day, type]) => [day, CARDIO_TYPES[type]])),
    cardioMinutes: dayPlannedDurations,
  }), [allExercises, dayCardioTypes, dayPlannedDurations, dayTitles])
  const effectiveDayCardioType = dayCardioTypes.get(effectiveDay) || null
  const CardioActivityIcon = cardioIconFor(effectiveDayCardioType)

  const workoutIndicators = useMemo(
    () => buildWorkoutIndicators(workoutLog, daysWithWorkouts, toISODate(new Date()), new Set(streak.protected_dates)),
    [workoutLog, daysWithWorkouts, streak.protected_dates],
  )

  // Earliest month the month-view calendar can navigate back to — the month of
  // the oldest workout_log row, or the current month if there's no history yet.
  const earliestCalendarMonth = useMemo(() => {
    if (workoutLog.length === 0) {
      const now = new Date()
      return new Date(now.getFullYear(), now.getMonth(), 1)
    }
    const earliestDate = workoutLog.reduce(
      (min, row) => (row.scheduled_date < min ? row.scheduled_date : min),
      workoutLog[0].scheduled_date,
    )
    const [y, m] = earliestDate.split('-').map(Number)
    return new Date(y, m - 1, 1)
  }, [workoutLog])

  const isPrevMonthDisabled =
    calendarMonth.getFullYear() === earliestCalendarMonth.getFullYear() &&
    calendarMonth.getMonth() === earliestCalendarMonth.getMonth()

  useEffect(() => {
    let currentCheck = null
    let nextCheckTimeout = null
    let isFirstCheck = true

    async function checkHealth() {
      // A check that's still running starts over: if the phone was asleep or
      // switching networks, its time may have run out without a fair chance.
      currentCheck?.abort()
      clearTimeout(nextCheckTimeout)
      const check = new AbortController()
      currentCheck = check

      const ok = await checkServer({
        signal: check.signal,
        // Right after opening the app there's nothing on screen yet, so saved
        // copies are used before knowing whether the server is really gone.
        onSlow: () => { if (isFirstCheck) setServerReachable(false) },
      })
      if (check.signal.aborted) return

      isFirstCheck = false
      setServerReachable(ok)
      setIsOffline(!ok)
      if (ok) {
        if (pendingEditsRef.current.size > 0) flushPendingEdits()
        flushPendingCardio()
        reloadSavedCopies()
      }

      // Poll faster while offline so recovery is noticed sooner, back to the
      // normal cadence once healthy again.
      nextCheckTimeout = setTimeout(checkHealth, ok ? 15000 : 3000)
    }

    // Replaces what was loaded while the server was unreachable.
    function reloadSavedCopies() {
      if (isPlanSavedCopyRef.current) setExercisesRefreshKey((k) => k + 1)
      if (isLogSavedCopyRef.current) setWorkoutLogRefreshKey((k) => k + 1)
      if (isTodaySavedCopyRef.current) setTodayRefreshKey((k) => k + 1)
    }

    checkHealth()

    // Also re-check immediately when the app comes back to the foreground,
    // instead of waiting for the next (possibly delayed) scheduled check.
    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') checkHealth()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    // The browser noticing a lost or new connection is a good moment too.
    window.addEventListener('offline', checkHealth)
    window.addEventListener('online', checkHealth)

    return () => {
      currentCheck?.abort()
      clearTimeout(nextCheckTimeout)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('offline', checkHealth)
      window.removeEventListener('online', checkHealth)
      setServerReachable(true)
    }
  }, [])

  // The health check above can finish before the user has loaded (it then has
  // nobody to flush for), so also send anything queued for this user as soon
  // as they're known and the server isn't known to be down.
  useEffect(() => {
    if (currentUserId && !isOffline) flushPendingCardio()
  }, [currentUserId, isOffline])

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
  }, [resolvedTheme])

  useEffect(() => {
    localStorage.setItem(THEME_MODE_STORAGE_KEY, themeMode)
    setResolvedTheme(resolveTheme(themeMode))

    if (themeMode !== 'system') return

    const mql = window.matchMedia('(prefers-color-scheme: dark)')
    function handleSystemChange() {
      setResolvedTheme(resolveTheme('system'))
    }
    mql.addEventListener('change', handleSystemChange)
    return () => mql.removeEventListener('change', handleSystemChange)
  }, [themeMode])

  useEffect(() => {
    if (login) return
    const controller = new AbortController()
    // Longer than the service worker's own 4s networkTimeoutSeconds, so it
    // always gets a chance to fall back to cache before we abort the request.
    const timeout = setTimeout(() => controller.abort(), 8000)

    apiFetch(`/api/users`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        setUsers(data)
        if (data.length > 0) {
          const savedId = Number(localStorage.getItem(CURRENT_USER_STORAGE_KEY))
          const saved = savedId && data.find((u) => u.id === savedId)
          setCurrentUser(saved || data[0])
        } else setLoading(false)
      })
      .catch(() => {
        setServerDown(true)
        setLoading(false)
      })
      .finally(() => clearTimeout(timeout))
  }, [login])

  useEffect(() => {
    if (!currentUser) return
    // Replacing a saved copy happens quietly, with the copy still on screen.
    const isQuiet = isPlanSavedCopyRef.current
    isPlanSavedCopyRef.current = false
    let usedSavedCopy = false
    if (!isQuiet) {
      setLoading(true)
      setError(null)
      setServerDown(false)
    }

    const controller = new AbortController()
    // Longer than the service worker's own 4s networkTimeoutSeconds, so it
    // always gets a chance to fall back to cache before we abort the request.
    const timeout = setTimeout(() => controller.abort(), 8000)

    Promise.all([
      apiFetch(`/api/exercises?user_id=${currentUser.id}`, { signal: controller.signal }).then((res) => {
        if (!res.ok) throw new Error('Failed to load exercises')
        usedSavedCopy = isSavedCopy(res)
        return res.json()
      }),
      apiFetch(`/api/day-plans?user_id=${currentUser.id}`, { signal: controller.signal }).then((r) => r.ok ? r.json() : []),
    ])
      .then(([exercisesData, plans]) => {
        isPlanSavedCopyRef.current = usedSavedCopy
        // Reapply any still-unsent edits on top of the fetched data — if we're
        // offline, this response may be a stale cached one predating the edit.
        let merged = exercisesData
        for (const [id, { updates }] of pendingEditsRef.current) {
          const edited = merged.find((item) => item.id === id)
          if (edited) merged = updateShared(merged, edited, updates)
        }
        setAllExercises(merged)
        const titlesMap = new Map(plans.map((p) => [p.day, p.title]))
        setDayTitles(titlesMap)
        const cardioMap = new Map(plans.filter((p) => p.cardio_type).map((p) => [p.day, p.cardio_type]))
        setDayCardioTypes(cardioMap)
        setDayPlannedDurations(new Map(plans.filter((p) => p.planned_duration).map((p) => [p.day, p.planned_duration])))
        // A cardio day is scheduled on its own, with or without stretches
        // under it — same rule backend/src/streak.js's getScheduledWeekdays
        // uses. Without this, a stretch-less cardio day reads as an empty
        // slot here, which opens the catch-up surfacing and keeps the
        // previous workout's grace window open past today.
        setDaysWithWorkouts(new Set([...merged.map((e) => e.day), ...cardioMap.keys()]))
      })
      .catch((err) => {
        if (isQuiet) {
          isPlanSavedCopyRef.current = true
        } else if (err.name === 'AbortError' || err.name === 'TypeError') {
          setServerDown(true)
        } else {
          setError(err.message)
        }
      })
      .finally(() => {
        clearTimeout(timeout)
        if (!isQuiet) setLoading(false)
      })
  }, [currentUser, exercisesRefreshKey])

  useEffect(() => {
    if (!currentUser) return
    const controller = new AbortController()
    apiFetch(`/api/workout-log/history?user_id=${currentUser.id}`, { signal: controller.signal })
      .then(async (res) => {
        const rows = res.ok ? await res.json() : []
        if (controller.signal.aborted) return
        const isSaved = isSavedCopy(res)
        // The cardio pill is only read from the log once, so a fresh log has to
        // ask for it again, unless the pill was changed here in the meantime.
        if (isLogSavedCopyRef.current && !isSaved && cardioChangedAtRef.current < logSavedCopyAtRef.current) {
          setCardioActivityCompleted(false)
          setCardioSession(null)
          cardioSeedKeyRef.current = null
        }
        if (isSaved && !isLogSavedCopyRef.current) logSavedCopyAtRef.current = Date.now()
        isLogSavedCopyRef.current = isSaved
        setIsLogSavedCopy(isSaved)
        setWorkoutLog(rows)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [currentUser, workoutLogRefreshKey])

  // Seeds completedExerciseIds from what's already persisted for today —
  // recordExerciseCompletion writes each checkbox toggle to workout_history
  // right away, but without this nothing ever reads it back, so a reload
  // (or just switching users) showed every exercise as uncompleted again
  // even though the backend had it recorded all along.
  useEffect(() => {
    if (!currentUser) return
    const controller = new AbortController()
    const todayISO = toISODate(new Date())
    const requestedAt = Date.now()
    apiFetch(`/api/workout-log/day?user_id=${currentUser.id}&date=${todayISO}`, { signal: controller.signal })
      .then(async (res) => {
        // Keeps what's on screen when only replacing a saved copy.
        if (!res.ok && isTodaySavedCopyRef.current) return
        const rows = res.ok ? await res.json() : []
        if (controller.signal.aborted) return
        const isSaved = isSavedCopy(res)
        const ids = new Set(rows.filter((row) => row.completed && row.exercise_id != null).map((row) => row.exercise_id))
        // Anything changed here that this answer doesn't include yet wins,
        // such as an exercise checked off while offline.
        for (const [id, change] of completionChangesRef.current) {
          const isIncluded = !isSaved && change.savedAt !== null && change.savedAt <= requestedAt
          if (change.date !== todayISO || isIncluded) continue
          if (change.completed) ids.add(id)
          else ids.delete(id)
        }
        isTodaySavedCopyRef.current = isSaved
        setIsTodaySavedCopy(isSaved)
        setCompletedExerciseIds(ids)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [currentUser, todayRefreshKey])

  // Only used to pick the muscle-diagram model (male/female) on a workout
  // card — not worth lifting the rest of the profile up here too, since
  // nothing else on this screen needs it.
  useEffect(() => {
    if (!currentUser) return
    const controller = new AbortController()
    apiFetch(`/api/profile?user_id=${currentUser.id}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setUserSex(data?.sex || null))
      .catch(() => {})
    return () => controller.abort()
  }, [currentUser])

  useEffect(() => {
    if (!currentUser || !historyDate) {
      setHistoryEntries([])
      return
    }
    const controller = new AbortController()
    setHistoryLoading(true)
    apiFetch(`/api/workout-log/day?user_id=${currentUser.id}&date=${historyDate}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : []))
      .then(setHistoryEntries)
      .catch(() => {})
      .finally(() => setHistoryLoading(false))
    return () => controller.abort()
  }, [currentUser, historyDate])

  useEffect(() => {
    if (!currentUser) return
    const controller = new AbortController()
    apiFetch(`/api/workout-log/streak?user_id=${currentUser.id}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (data) setStreak(data) })
      .catch(() => {})
    return () => controller.abort()
  }, [currentUser, workoutLogRefreshKey])

  // Runs the flare for a fixed 1s regardless of what happens afterward — once
  // started (by a streak tick-up or a hover), it always plays out in full;
  // hover is just a trigger, not something that can cut it short by leaving.
  function triggerFlameFlare() {
    if (flameTimeoutRef.current) clearTimeout(flameTimeoutRef.current)
    setFlameAnimating(true)
    flameTimeoutRef.current = setTimeout(() => {
      setFlameAnimating(false)
      flameTimeoutRef.current = null
    }, 1000)
  }

  // "Rekindle" flare: fires once, briefly, whenever the streak ticks up while
  // sitting at (or just reaching) its all-time best — not continuous, not on
  // every load, only on that specific upward tick.
  useEffect(() => {
    const prev = prevStreakRef.current
    prevStreakRef.current = streak.current_streak
    if (streak.current_streak > prev && streak.current_streak === streak.longest_streak) {
      triggerFlameFlare()
    }
  }, [streak.current_streak, streak.longest_streak])

  // Keeps a running snapshot of completedExerciseIds from the last render
  // where the day *wasn't* fully complete yet — so the moment it flips to
  // complete, this still holds the "just before" state to diff against.
  useEffect(() => {
    if (exercises.length === 0) return
    if (!exercises.every((item) => completedExerciseIds.has(item.id))) {
      preCompletionSnapshotRef.current = completedExerciseIds
    }
  }, [completedExerciseIds, exercises])

  // The date the live (not history) view's completion actions apply to — a
  // surfaced catch-up's original date, otherwise today.
  const liveScheduledDate = isShowingCatchUp ? catchUp.scheduled_date : toISODate(new Date())

  // The play/pause clock behind the cardio card — see useWorkoutTimer.js.
  const workoutTimer = useWorkoutTimer(currentUser?.id, liveScheduledDate)
  const plannedMinutes = dayPlannedDurations.get(effectiveDay) || null
  // Fills clockwise toward the planned length and just stays full once past
  // it; with no planned length there's nothing to fill toward, so no ring.
  const timerRingProgress = workoutTimer.status !== 'idle' && plannedMinutes
    ? Math.min(1, workoutTimer.elapsedMs / (plannedMinutes * 60000))
    : null

  // A day's own selection resets the cardio flag above — it only ever
  // means "today's cardio activity, as currently viewed, was marked done."
  // Clearing the seed key too lets the effect below re-read it from the
  // server when coming back to today.
  const cardioSeedKeyRef = useRef(null)
  useEffect(() => {
    setCardioActivityCompleted(false)
    setCardioSession(null)
    cardioSeedKeyRef.current = null
  }, [selectedDay])

  // Reads the cardio pill's state back from the day's log row, the way
  // completedExerciseIds is read back for stretches — without this a reload
  // showed "Complete" again for an entry already checked off. Seeded once per
  // (user, date): the log refetches after every completion, and re-seeding
  // on each of those would overwrite a tap whose save is still in flight.
  useEffect(() => {
    if (!currentUser || historyDate || selectedDay !== today) return
    const row = workoutLog.find((r) => r.scheduled_date === liveScheduledDate)
    // Anything still waiting to be sent is newer than whatever the server
    // has (or the server may be unreachable and the log empty), so it wins.
    const pending = readPendingCardio(currentUser.id)[liveScheduledDate]
    if (!row && !pending) return
    const key = `${currentUser.id}|${liveScheduledDate}`
    if (cardioSeedKeyRef.current === key) return
    cardioSeedKeyRef.current = key
    if (pending) {
      setCardioActivityCompleted(!!pending.done)
      setCardioSession(pending.done ? (pending.session !== undefined ? pending.session : sessionFromLogRow(row)) : null)
      return
    }
    setCardioActivityCompleted(!!row.cardio_done)
    setCardioSession(row.cardio_done ? sessionFromLogRow(row) : null)
  }, [workoutLog, currentUser, historyDate, selectedDay, liveScheduledDate])

  // Saves the cardio pill (and optionally the session behind it) the way the
  // pending edits above are saved: written to local storage first, then sent;
  // if the send doesn't land it stays queued and goes out when the server is
  // reachable again (see flushPendingCardio). `session` is tri-state — omit
  // it to leave the stored session alone, pass null to clear it, or pass the
  // session to replace it. Un-doing (done: false) always clears the session.
  function persistCardioDone(done, session) {
    if (!currentUser || historyDate || selectedDay !== today) return
    cardioChangedAtRef.current = Date.now()
    if (!done) {
      setCardioSession(null)
      if (workoutTimer.status !== 'idle') workoutTimer.reset()
    } else if (session !== undefined) setCardioSession(session)

    const uid = currentUser.id
    const date = liveScheduledDate
    const queue = readPendingCardio(uid)
    const previous = queue[date]
    const entry = { done: !!done }
    if (done) {
      if (session !== undefined) entry.session = session
      else if (previous?.done && previous.session !== undefined) entry.session = previous.session
    }
    queue[date] = entry
    writePendingCardio(uid, queue)
    sendPendingCardio(uid, date)
  }

  function sendPendingCardio(uid, date) {
    const entry = readPendingCardio(uid)[date]
    if (!entry) return
    const body = { user_id: uid, scheduled_date: date, done: entry.done }
    if (entry.done && entry.session !== undefined) body.session = entry.session
    apiFetch(`/api/workout-log/cardio-done`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then((res) => {
        // 400/404 won't ever succeed on retry (bad payload, or no log row for
        // that date), so those are dropped rather than retried forever.
        if (!res.ok && res.status !== 400 && res.status !== 404) return
        const latest = readPendingCardio(uid)
        // A newer tap on the same date replaced this entry while it was in
        // flight — leave that one queued.
        if (JSON.stringify(latest[date]) !== JSON.stringify(entry)) return
        delete latest[date]
        writePendingCardio(uid, latest)
      })
      .catch(() => {})
  }

  function flushPendingCardio() {
    const uid = currentUserRef.current?.id
    if (!uid) return
    for (const date of Object.keys(readPendingCardio(uid))) sendPendingCardio(uid, date)
  }

  useEffect(() => {
    if (!currentUser || historyDate || selectedDay !== today) return
    // A cardio day needs both signals — the activity itself (its own pill,
    // independent of any exercises) and any stretches alongside it (same
    // per-exercise completion every other day uses) — before the whole day
    // counts as done. A non-cardio day is unchanged: exercises-only, same
    // as it's always been.
    const stretchesDone = exercises.length === 0 || exercises.every((item) => completedExerciseIds.has(item.id))
    const isDone = effectiveDayCardioType
      ? cardioActivityCompleted && stretchesDone
      : exercises.length > 0 && stretchesDone
    if (!isDone) return
    // A saved copy may still say "all done" for a workout that was undone since.
    // This runs again once the real answer has replaced it.
    if (isTodaySavedCopy || isLogSavedCopy) return

    const todayISO = toISODate(new Date())
    // Completing a surfaced catch-up workout resolves *its* original scheduled
    // date (marked performed today, i.e. late) rather than today's date — today
    // was never actually scheduled in this case.
    const scheduledDate = isShowingCatchUp ? catchUp.scheduled_date : todayISO
    const oldStreak = streak.current_streak
    // The ids that just flipped complete this round — either the whole cascade
    // batch (diffed against the snapshot frozen when the button was clicked) or
    // the single card whose swipe finished the day.
    const baseline = cascadeStartSnapshotRef.current ?? preCompletionSnapshotRef.current
    const batchIds = exercises
      .filter((item) => !baseline.has(item.id))
      .map((item) => item.id)
    cascadeStartSnapshotRef.current = null
    apiFetch(`/api/workout-log/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: currentUser.id, scheduled_date: scheduledDate, performed_date: todayISO }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((result) => {
        if (!result) return
        // Already recorded as done (this is just a reload re-sending it):
        // nothing to celebrate, and the undo batch restored from storage
        // stays as it is rather than being replaced by this empty diff.
        if (result.alreadyPerformed) return
        setWorkoutLogRefreshKey((k) => k + 1)
        rememberCompletionBatch({ ids: batchIds, scheduledDate })
        setCelebration({
          message: WORKOUT_COMPLETE_MESSAGES[Math.floor(Math.random() * WORKOUT_COMPLETE_MESSAGES.length)],
          oldStreak,
          newStreak: result.current_streak,
          isNewBest: result.current_streak === result.longest_streak,
        })
      })
      .catch(() => {})
    // Deliberately excludes `streak` — it's only read to snapshot the
    // pre-completion value at the moment this fires, not to react to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completedExerciseIds, exercises, selectedDay, currentUser, isShowingCatchUp, catchUp, historyDate, cardioActivityCompleted, effectiveDayCardioType, isTodaySavedCopy, isLogSavedCopy])

  // The part of taking back a day's completion that doesn't depend on which
  // control did it: the server's streak result, the in-memory batch, and the
  // header streak's tick-down roll.
  function applyDayUncompleted(result, oldStreak) {
    setStreak(result)
    rememberCompletionBatch(null)
    setWorkoutLogRefreshKey((k) => k + 1)
    setCelebration(null)
    // Header streak number normally just silently updates behind the
    // celebration overlay on a real completion — undo has no overlay to
    // hide behind, so it plays its own little tick-down roll instead.
    if (result.current_streak !== oldStreak) {
      setStreakUndoTick({ from: oldStreak, to: result.current_streak })
      setTimeout(() => setStreakUndoTick(null), 500)
    }
  }

  function postUncompleteDay(scheduledDate) {
    return apiFetch(`/api/workout-log/uncomplete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: currentUser.id, scheduled_date: scheduledDate }),
    }).then((res) => (res.ok ? res.json() : null))
  }

  function handleUndoComplete() {
    if (!lastCompletionBatch || !currentUser) return
    const { ids, scheduledDate } = lastCompletionBatch
    const oldStreak = streak.current_streak
    postUncompleteDay(scheduledDate)
      .then((result) => {
        if (!result) return
        setCompletedExerciseIds((current) => {
          const next = new Set(current)
          ids.forEach((id) => next.delete(id))
          return next
        })
        ids.forEach((id) => recordExerciseCompletion(id, false))
        // Complete Workout also completes a cardio day's own entry, so undoing
        // it takes that back too (a no-op on days that aren't cardio).
        setCardioActivityCompleted(false)
        persistCardioDone(false)
        // See toggleCompleted's comment — leaving this non-zero would replay
        // the cascade on a future remount (e.g. Settings and back).
        setCascadeToken(0)
        applyDayUncompleted(result, oldStreak)
        // Briefly flags just the reverted cards so they play a fade instead of
        // snapping straight to their uncompleted look.
        setJustRevertedIds(new Set(ids))
        setTimeout(() => setJustRevertedIds(new Set()), 450)
      })
      .catch(() => {})
  }

  // The cardio pill is its own revert: tapping "Completed" takes the
  // completion back. If that completion is what finished the day (the batch
  // below is the one recorded for it), the server's record and the streak
  // are rolled back too — otherwise the pill would read "Complete" while
  // the day stayed performed. This is the only way to undo a cardio day with
  // no stretches, which never shows the Undo button (that one hangs off
  // Complete Workout).
  // Completes the cardio entry from the log sheet: with the session the user
  // entered, or with none at all when they skip the details.
  function completeCardioFromSheet(session) {
    setLogSessionOpen(false)
    setCardioActivityCompleted(true)
    persistCardioDone(true, session)
  }

  // Shared by the cardio card's Complete button and the bottom Complete
  // Workout button. A timer that was started (running or paused) already holds
  // everything the session needs, so finishing it saves that directly. Without
  // one, the log sheet asks for the start and length — completing (and, if it
  // finishes the day, the celebration) then happens from the sheet, and
  // cancelling it leaves the day incomplete.
  function startCardioCompletion() {
    if (workoutTimer.status === 'idle') {
      setLogSessionOpen(true)
      return
    }
    const session = workoutTimer.finish()
    setCardioActivityCompleted(true)
    persistCardioDone(true, session || undefined)
  }

  function handleToggleCardioActivity() {
    if (!cardioActivityCompleted) {
      startCardioCompletion()
      return
    }
    setCardioActivityCompleted(false)
    persistCardioDone(false)
    if (!currentUser || lastCompletionBatch?.scheduledDate !== liveScheduledDate) return
    const oldStreak = streak.current_streak
    postUncompleteDay(liveScheduledDate)
      .then((result) => {
        if (result) applyDayUncompleted(result, oldStreak)
      })
      .catch(() => {})
  }

  useEffect(() => {
    if (!monthOpen) return

    function handleClickOutside(e) {
      if (!e.target.closest('.month-picker')) {
        closeMonth()
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [monthOpen])

  useEffect(() => {
    if (!musicPanelOpen) return

    function handleClickOutside(e) {
      if (
        musicButtonRef.current && !musicButtonRef.current.contains(e.target) &&
        musicPanelElRef.current && !musicPanelElRef.current.contains(e.target)
      ) {
        setMusicPanelOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [musicPanelOpen])

  // The panel's position is measured once, against its anchor icon, when it
  // opens (see MusicProviderPanel) — it doesn't track the anchor across a
  // scroll, so it'd otherwise end up floating over whatever content happens
  // to have scrolled underneath it. Simplest fix is to just close it, same
  // as a click outside would. `capture: true` catches scrolling on any
  // scrollable element, not just the window.
  useEffect(() => {
    if (!musicPanelOpen) return

    function handleScroll() {
      setMusicPanelOpen(false)
    }

    window.addEventListener('scroll', handleScroll, { capture: true, passive: true })
    return () => window.removeEventListener('scroll', handleScroll, { capture: true })
  }, [musicPanelOpen])

  // Remove-mode is only ever entered via the long-press below — closing the
  // panel any other way (click-outside, a plain tap) should always drop
  // back to it, so it never carries over into a later, freshly-opened panel.
  useEffect(() => {
    if (!musicPanelOpen) setMusicPanelRemoveMode(false)
  }, [musicPanelOpen])

  function toggleMusicPanel() {
    if (musicLongPressFiredRef.current) {
      // The pointerup that follows a long-press also fires a click — this
      // swallows that one so it doesn't immediately re-toggle what the
      // long-press just opened.
      musicLongPressFiredRef.current = false
      return
    }
    setMusicPanelRemoveMode(false)
    setMusicPanelOpen((open) => !open)
  }

  // No native "long press" event exists — this is the standard DIY version:
  // a timer started on pointerdown, cancelled on pointerup/leave/cancel.
  // Scoped to touch/pen only (pointerType check) since desktop already has
  // its own removal affordance (hover-to-reveal the small X on each cell).
  function handleMusicPointerDown(e) {
    if (e.pointerType === 'mouse') return
    musicLongPressFiredRef.current = false
    musicLongPressTimerRef.current = setTimeout(() => {
      musicLongPressFiredRef.current = true
      setMusicPanelRemoveMode(true)
      setMusicPanelOpen(true)
    }, 500)
  }

  function cancelMusicLongPress() {
    clearTimeout(musicLongPressTimerRef.current)
  }

  function closeMonth() {
    setMonthOpen(false)
  }

  function toggleMonth() {
    if (!monthOpen) setCalendarMonth(new Date())
    setMonthOpen(!monthOpen)
  }

  function shiftMonth(delta) {
    setCalendarMonth((current) => {
      const next = new Date(current.getFullYear(), current.getMonth() + delta, 1)
      if (delta < 0 && next < earliestCalendarMonth) return current
      return next
    })
  }

  // Weekday picker: always shows that day's plan, even for a day that's
  // already passed this week — canViewRecordedWorkout (derived above from
  // selectedDay) is what offers a link into its recorded history instead.
  function selectWeekday(day) {
    setSelectedDay(day)
    setHistoryDate(null)
    closeMonth()
  }

  // Month view: an explicit date, so today/future always means live, and any
  // past date always means history — no "most recent occurrence" ambiguity.
  function selectMonthDay(date) {
    const iso = toISODate(date)
    const todayISO = toISODate(new Date())
    setSelectedDay(weekdayNameFromISO(iso))
    setHistoryDate(iso < todayISO ? iso : null)
    closeMonth()
  }

  function viewCurrentPlan() {
    setHistoryDate(null)
  }

  function viewRecordedWorkout() {
    if (selectedOccurrenceISO) setHistoryDate(selectedOccurrenceISO)
  }

  // The pending edits made to this card's exercise, from any of its days.
  function pendingIdsFor(id, pending) {
    const card = allExercises.find((item) => item.id === id)
    return [...pending.keys()].filter((otherId) => {
      if (otherId === id) return true
      const other = allExercises.find((item) => item.id === otherId)
      return !!card && !!other && isSameExercise(card, other)
    })
  }

  function pendingFieldsFor(id) {
    return pendingIdsFor(id, pendingEdits).flatMap((otherId) => pendingEdits.get(otherId).changedFields)
  }

  // `updates` always holds the full set of numbers, so a newer edit replaces
  // an unsent one for the same exercise, even if that was made on another day.
  function markEditPending(id, updates, changedFields) {
    setPendingEdits((current) => {
      const next = new Map(current)
      const mergedFields = new Set(changedFields)
      for (const otherId of pendingIdsFor(id, current)) {
        for (const field of current.get(otherId).changedFields) mergedFields.add(field)
        next.delete(otherId)
      }
      next.set(id, { updates, changedFields: [...mergedFields] })
      persistPending(next)
      return next
    })
  }

  function updateExercise(id, updates, changedFields = []) {
    setAllExercises((current) => {
      const edited = current.find((item) => item.id === id)
      return edited ? updateShared(current, edited, updates) : current
    })

    if (isOffline) {
      markEditPending(id, updates, changedFields)
      return
    }

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 4000)

    apiFetch(`/api/exercises/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error('Failed to save')
        setPendingEdits((current) => {
          const sent = pendingIdsFor(id, current)
          if (sent.length === 0) return current
          const next = new Map(current)
          for (const otherId of sent) next.delete(otherId)
          persistPending(next)
          return next
        })
      })
      .catch(() => {
        markEditPending(id, updates, changedFields)
      })
      .finally(() => clearTimeout(timeout))
  }

  function swapExercise(id, reason, otherText) {
    return apiFetch(`/api/exercises/${id}/swap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason, other_text: otherText }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((updated) => {
        if (!updated) return
        setAllExercises((current) => applyServerCard(current, updated))
      })
      .catch(() => {})
  }

  function updateExerciseFromChat(updated) {
    setAllExercises((current) => applyServerCard(current, updated))
  }

  const [planGenerating, setPlanGenerating] = useState(false)
  const [planPhase, setPlanPhase] = useState('thinking')
  const [planStructure, setPlanStructure] = useState(null)
  const [regenOpen, setRegenOpen] = useState(false)
  const [settingsClosing, setSettingsClosing] = useState(false)
  const [settingsOpening, setSettingsOpening] = useState(false)
  // Easter egg: tapping the Settings logo 5 times in a row triggers nyan cat
  // (see https://github.com/cristurm/nyan-cat — not wired up yet, just the
  // click-counting framework for now). 3 taps plays a one-shot 360° spin as
  // a "you're getting warmer" cue along the way.
  const [logoTapCount, setLogoTapCount] = useState(0)
  const [logoSpinToken, setLogoSpinToken] = useState(0)
  const [logoSparksActive, setLogoSparksActive] = useState(false)
  const [nyanCats, setNyanCats] = useState([])
  const lastLogoTapRef = useRef(0)
  const nyanAudioRef = useRef(null)
  const nyanCatIdRef = useRef(0)

  // Releases a new cat into a random free vertical slot every ~8s while
  // active, and removes each one once its own crossing animation finishes
  // (matching --cross-duration below). Picking only from slots nothing else
  // currently holds is what prevents two cats overlapping vertically — if
  // every slot is taken this round, the spawn is just skipped.
  useEffect(() => {
    if (!logoSparksActive) {
      setNyanCats([])
      return
    }

    const timeoutIds = []

    function spawnCat() {
      setNyanCats((current) => {
        const usedSlots = new Set(current.map((cat) => cat.slot))
        const freeSlots = NYAN_CAT_SLOT_PERCENTS.map((_, i) => i).filter((i) => !usedSlots.has(i))
        if (freeSlots.length === 0) return current
        const slot = freeSlots[Math.floor(Math.random() * freeSlots.length)]
        const top = NYAN_CAT_SLOT_PERCENTS[slot] + (Math.random() * 6 - 3)
        const duration = 12 + Math.random() * 6
        const id = ++nyanCatIdRef.current
        timeoutIds.push(setTimeout(() => {
          setNyanCats((c) => c.filter((cat) => cat.id !== id))
        }, duration * 1000))
        return [...current, { id, slot, top, duration }]
      })
    }

    function scheduleNext() {
      timeoutIds.push(setTimeout(() => {
        spawnCat()
        scheduleNext()
      }, NYAN_CAT_SPAWN_INTERVAL_MS + (Math.random() * 2000 - 1000)))
    }



    spawnCat()
    scheduleNext()

    return () => timeoutIds.forEach(clearTimeout)
  }, [logoSparksActive])

  // Every word on screen becomes "meow" for as long as the egg runs; the
  // returned restore function puts the real copy back on cleanup.
  useEffect(() => {
    if (!logoSparksActive) return
    return meowifyDocument()
  }, [logoSparksActive])

  // Streamed straight from the Internet Archive at play time — nothing is
  // downloaded into this repo or served by our own backend.
  useEffect(() => {
    const el = nyanAudioRef.current
    if (!el) return
    if (logoSparksActive) {
      el.currentTime = 0
      el.play().catch(() => {})
    } else {
      el.pause()
    }
  }, [logoSparksActive])
  const isLivePlan = !historyDate && selectedDay === today
  const doneCount = exercises.filter((item) => completedExerciseIds.has(item.id)).length
  // Play mode: the exercise picked from its lists, if any, and those put off
  // with "Do later", which only count for the workout they were put off in.
  const [playPickedId, setPlayPickedId] = useState(null)
  const [playLater, setPlayLater] = useState({ date: null, ids: [] })
  const playLaterIds = playLater.date === liveScheduledDate ? playLater.ids : []
  const isUndone = (id) => !completedExerciseIds.has(id)
  const playItem = exercises.find((item) => item.id === playPickedId)
    ?? exercises.find((item) => isUndone(item.id) && !playLaterIds.includes(item.id))
    ?? exercises.find((item) => item.id === playLaterIds.find(isUndone))
    ?? exercises.find((item) => isUndone(item.id))
  // Stays the same while Complete Workout ticks off the cards one by one.
  const [cascadeItemId, setCascadeItemId] = useState(null)
  const upNextItem = (cascadeToken > 0 && exercises.find((item) => item.id === cascadeItemId)) || playItem
  // Also when there's nothing left to play, such as when the day changes.
  const isPlayOver = !isLivePlan || doneCount === exercises.length
  // The view a chat or timer was opened from, to go back to.
  const returnViewRef = useRef('home')

  function openPlay() {
    setPlayPickedId(null)
    setView('play')
    window.scrollTo(0, 0)
    window.history.pushState({ view: 'play' }, '')
  }

  function pickInPlay(id) {
    setPlayPickedId(id)
    setPlayLater({ date: liveScheduledDate, ids: playLaterIds.filter((otherId) => otherId !== id) })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function doLaterInPlay(id) {
    setPlayPickedId(null)
    setPlayLater({ date: liveScheduledDate, ids: [...playLaterIds.filter((otherId) => otherId !== id), id] })
  }

  // On to the next exercise, but the last one stays until Play mode closes.
  function moveOnInPlay(id) {
    setPlayPickedId(doneCount >= exercises.length - 1 ? id : null)
  }

  // Leaves Play mode once the last card's swipe has been seen.
  useEffect(() => {
    if (view !== 'play' || !isPlayOver) return
    const timeout = setTimeout(() => window.history.back(), 350)
    return () => clearTimeout(timeout)
  }, [view, isPlayOver])

  const [chatExercise, setChatExercise] = useState(null)
  const [chatReturnExerciseId, setChatReturnExerciseId] = useState(null)
  const chatScrollYRef = useRef(0)
  const [timerExercise, setTimerExercise] = useState(null)
  const [timerReturnExerciseId, setTimerReturnExerciseId] = useState(null)
  const timerScrollYRef = useRef(0)

  function openChat(exercise) {
    chatScrollYRef.current = window.scrollY
    returnViewRef.current = view
    setChatExercise(exercise)
    setView('chat')
    window.history.pushState({ view: 'chat' }, '')
  }

  function closeChat() {
    setChatReturnExerciseId(chatExercise?.id ?? null)
    setView(returnViewRef.current)
    setChatExercise(null)
  }

  useEffect(() => {
    if (view !== returnViewRef.current || chatReturnExerciseId == null) return
    window.scrollTo(0, chatScrollYRef.current)
    setChatReturnExerciseId(null)
  }, [view, chatReturnExerciseId])

  function openTimer(exercise) {
    timerScrollYRef.current = window.scrollY
    returnViewRef.current = view
    setTimerExercise(exercise)
    setView('timer')
    window.history.pushState({ view: 'timer' }, '')
  }

  function closeTimer() {
    setTimerReturnExerciseId(timerExercise?.id ?? null)
    setView(returnViewRef.current)
    setTimerExercise(null)
  }

  useEffect(() => {
    if (view !== returnViewRef.current || timerReturnExerciseId == null) return
    window.scrollTo(0, timerScrollYRef.current)
    setTimerReturnExerciseId(null)
  }, [view, timerReturnExerciseId])

  // Lets the Android back button (and back gesture) close whichever full-screen
  // view is open instead of exiting the app — the open* functions above push a
  // history entry, and the close buttons below go through history.back() so
  // both paths converge here.
  useEffect(() => {
    function handlePopState() {
      if (view === 'chat') closeChat()
      else if (view === 'timer') closeTimer()
      else if (view === 'play') setView('home')
      else if (view === 'settings') {
        if (settingsGuardRef.current?.(() => window.history.back())) {
          // Going back already left this page's entry, so it's added again.
          window.history.pushState({ view: 'settings' }, '')
        } else closeSettings()
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
    // The close functions are new on every render, but only read the values
    // listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, chatExercise, timerExercise])

  // Triggered from Edit Plan's Generate menu (see onRegeneratePlan below) via
  // RegeneratePlanModal's confirm step. Closes both the modal and Edit Plan
  // itself the moment generation starts — Edit Plan's draft is a one-time
  // snapshot of allExercises taken at mount, so it'd go stale mid-regenerate
  // rather than reflecting the wipe-and-rebuild happening underneath it.
  async function handleGenerate(settings) {
    setRegenOpen(false)
    setView('settings')
    setPlanPhase('thinking')
    setPlanGenerating(true)
    setPlanStructure(null)

    try {
      const res = await apiFetch(`/api/plan/structure`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: currentUser.id,
          days_per_week: settings.daysPerWeek,
          start_day: settings.startDay,
          beginner_mode: settings.beginner,
          include_warm_up: settings.includeWarmUp,
          include_stretch: settings.includeStretch,
        }),
      })
      if (!res.ok) throw new Error('Plan structure failed')
      const { days } = await res.json()

      const structure = days.map((d) => ({ ...d, completed: 0, done: false }))
      setPlanStructure(structure)
      setPlanPhase('generating')

      const addPicture = createPictureFinder()
      await Promise.all(
        structure.map((dayPlan, dayIndex) =>
          Promise.all(
            dayPlan.exercises.map(async (exerciseName, position) => {
              const generated = await apiFetch(`/api/exercises/generate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title: exerciseName, day: dayPlan.day, user_id: currentUser.id, sort_order: position }),
              })
              if (settings.includePictures && generated.ok) await addPicture(await generated.json())
              setPlanStructure((prev) =>
                prev.map((d, i) =>
                  i === dayIndex
                    ? { ...d, completed: d.completed + 1, done: d.completed + 1 >= d.exercises.length }
                    : d,
                ),
              )
            }),
          ),
        ),
      )
    } catch (err) {
      console.error('Plan generation failed', err)
    } finally {
      setPlanGenerating(false)
      setExercisesRefreshKey((k) => k + 1)
    }
  }

  function closeSettings() {
    setSettingsClosing(true)
    setTimeout(() => setSettingsClosing(false), 400)
    setView('home')
  }

  function openSettings(section = 'profile') {
    setSettingsSection(section)
    setSettingsOpening(true)
    setTimeout(() => setSettingsOpening(false), 350)
    setView('settings')
    window.history.pushState({ view: 'settings' }, '')
  }

  function toggleSettings(e) {
    if (view === 'settings') {
      e.currentTarget.blur()
      window.history.back()
    } else {
      openSettings()
    }
  }

  // In the header on the phone, and under the list on desktop.
  function renderSettingsLogo() {
    return (
      <button type="button" className="logo-btn" onClick={handleLogoTap} aria-label="GymBuddy logo">
        <Logo
          key={logoSpinToken}
          height={isWide ? 48 : 64}
          className={`page-logo ${logoSpinToken > 0 ? 'is-spinning' : ''}`}
        />
      </button>
    )
  }

  function renderSettings() {
    const props = {
      planDays,
      themeMode,
      onChangeThemeMode: setThemeMode,
      onChangeBeginnerMode: (val) => {
        setBeginnerMode(val)
        localStorage.setItem(BEGINNER_MODE_STORAGE_KEY, String(val))
      },
      onEditPlan: () => setView('editPlan'),
      musicProvider,
      onChangeMusicProvider: (id) => {
        setMusicProvider(id)
        localStorage.setItem(MUSIC_PROVIDER_STORAGE_KEY, id)
      },
      version: APP_VERSION,
      reportBugUrl: REPORT_BUG_URL,
      isOffline,
      users,
      currentUser,
      onChangeUser: (user) => {
        setCurrentUser(user)
        localStorage.setItem(CURRENT_USER_STORAGE_KEY, String(user.id))
      },
      googlePicture: login?.picture,
      hasLogin: !!login,
      onLogOut,
      onStreakFreezeChange: () => setWorkoutLogRefreshKey((k) => k + 1),
    }
    if (isWide) {
      return (
        <SettingsWide
          key={currentUser?.id}
          section={settingsSection}
          onChangeSection={setSettingsSection}
          guardRef={settingsGuardRef}
          logo={renderSettingsLogo()}
          {...props}
        />
      )
    }
    return (
      <SettingsPage
        flashStreakFreeze={settingsSection === 'freeze'}
        onEditProfile={() => setView('workoutProfile')}
        {...props}
      />
    )
  }

  // Only counts on the Settings screen — tapping the logo elsewhere is a
  // no-op. Resets if taps are too spread out (over 1.5s apart), since this
  // is meant to be a deliberate quick-tap sequence, not something that can
  // accumulate by accident across an entire visit.
  function handleLogoTap() {
    if (view !== 'settings') return

    // While the spark screen is running, any tap on the logo is "stop",
    // not another step toward re-triggering it.
    if (logoSparksActive) {
      setLogoSparksActive(false)
      setLogoTapCount(0)
      return
    }

    const now = Date.now()
    const next = now - lastLogoTapRef.current > 1500 ? 1 : logoTapCount + 1
    lastLogoTapRef.current = now
    setLogoTapCount(next)

    if (next === 3) {
      setLogoSpinToken((t) => t + 1)
    } else if (next === 5) {
      // TODO: full nyan cat run (https://github.com/cristurm/nyan-cat) — for
      // now the 5th tap starts the spark screen, running until tapped again.
      setLogoSparksActive(true)
      setLogoTapCount(0)
    }
  }

  // On a phone the links open from the top row, on desktop they're on the page.
  const musicPicker = !isWide && musicProvider !== 'none' && (
    <div className="music-provider-picker">
      <button
        type="button"
        ref={musicButtonRef}
        className={`music-provider-btn ${musicPanelOpen ? 'is-active' : ''}`}
        onClick={toggleMusicPanel}
        onPointerDown={handleMusicPointerDown}
        onPointerUp={cancelMusicLongPress}
        onPointerLeave={cancelMusicLongPress}
        onPointerCancel={cancelMusicLongPress}
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Music provider"
        aria-expanded={musicPanelOpen}
      >
        <MusicProviderIcon provider={musicProvider} size={28} />
      </button>

      {musicPanelOpen && (
        <MusicProviderPanel
          userId={currentUser?.id}
          provider={musicProvider}
          panelRef={musicPanelElRef}
          anchorRef={musicButtonRef}
          boundsRef={pageRef}
          removeMode={musicPanelRemoveMode}
          isOffline={isOffline}
        />
      )}
    </div>
  )

  const musicShelf = isWide && musicProvider !== 'none' && (
    <MusicShelf
      userId={currentUser?.id}
      providerLabel={musicProvider.charAt(0).toUpperCase() + musicProvider.slice(1)}
      icon={<MusicProviderIcon provider={musicProvider} size={20} />}
      isOffline={isOffline}
    />
  )

  // On desktop the month opens from the week row instead of the day's name.
  const DayHeading = isWide ? 'div' : 'button'
  const monthPanel = (
    <div className="plan-menu plan-menu-month" role="dialog" aria-label="Month">
      <div className="month-nav-header">
        <button
          type="button"
          className="month-nav-btn"
          onClick={() => shiftMonth(-1)}
          disabled={isPrevMonthDisabled}
          aria-label="Previous month"
        >
          <ChevronLeftIcon size={16} />
        </button>
        <span className="month-nav-label">
          {calendarMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </span>
        <button
          type="button"
          className="month-nav-btn is-next"
          onClick={() => shiftMonth(1)}
          aria-label="Next month"
        >
          <ChevronLeftIcon size={16} />
        </button>
      </div>

      <div className="month-grid">
        {(() => {
          const weeks = getMonthGridWeeks(calendarMonth)
          const lastRowLine = weeks.length + 2
          return (
            <>
              {weekdays.map((day, index) =>
                daysWithWorkouts.has(day) ? (
                  <div
                    key={`bg-${day}`}
                    className="month-grid-column-bg"
                    style={{ gridColumn: index + 1, gridRow: `1 / ${lastRowLine}` }}
                    aria-hidden="true"
                  />
                ) : null,
              )}
              {weekdays.map((day, index) => (
                <span
                  key={day}
                  className={`month-grid-weekday ${daysWithWorkouts.has(day) ? 'has-workout' : ''}`}
                  style={{ gridColumn: index + 1, gridRow: 1 }}
                >
                  {day.slice(0, 3)}
                </span>
              ))}
              {weeks.flatMap((week, weekIndex) =>
                week.map((cell, cellIndex) => {
                  const gridColumn = cellIndex + 1
                  const gridRow = weekIndex + 2
                  if (!cell) return <span key={`${weekIndex}-${cellIndex}`} className="month-grid-day is-blank" style={{ gridColumn, gridRow }} />
                  const isToday = cell.date.toDateString() === new Date().toDateString()
                  const indicator = workoutIndicators.get(toISODate(cell.date))
                  return (
                    <button
                      type="button"
                      key={`${weekIndex}-${cellIndex}`}
                      className={`month-grid-day ${isToday ? 'is-today' : ''} ${toISODate(cell.date) === shownISO ? 'is-picked' : ''}`}
                      style={{ gridColumn, gridRow }}
                      onClick={() => selectMonthDay(cell.date)}
                    >
                      <span className="month-grid-day-num">{cell.day}</span>
                      <span className={`month-grid-day-dot ${indicator ? `is-${indicator}` : 'is-empty'}`} aria-hidden="true" />
                    </button>
                  )
                }),
              )}
            </>
          )
        })()}
      </div>

      <button
        type="button"
        className="month-legend-toggle"
        onClick={() => setLegendOpen((v) => !v)}
        aria-expanded={legendOpen}
      >
        Legend
        <ChevronDownIcon size={12} className={`month-legend-chevron ${legendOpen ? 'is-open' : ''}`} />
      </button>
      <div className={`month-legend ${legendOpen ? 'is-open' : ''}`}>
        <div className="month-legend-inner">
          <div className="month-legend-row">
            <span className="month-grid-day-dot is-green" aria-hidden="true" />
            <span>Workout completed</span>
          </div>
          <div className="month-legend-row">
            <span className="month-grid-day-dot is-turquoise" aria-hidden="true" />
            <span>Cardio day completed</span>
          </div>
          <div className="month-legend-row">
            <span className="month-grid-day-dot is-orange" aria-hidden="true" />
            <span>Missed — still within the grace window</span>
          </div>
          <div className="month-legend-row">
            <span className="month-grid-day-dot is-red" aria-hidden="true" />
            <span>Missed — grace window closed</span>
          </div>
          <div className="month-legend-row">
            <span className="month-grid-day-dot is-purple" aria-hidden="true" />
            <span>Missed — protected by Streak Freeze</span>
          </div>
        </div>
      </div>
    </div>
  )

  const isDayReady = !loading && !serverDown && !showFreezeScreen && !error

  const homeBanner = (
    <HomeBanner
      messages={homeBannerMessages}
      minimized={homeBannerMinimized}
      onMinimize={() => setHomeBannerMinimized(true)}
      alwaysOpen={isWide}
    />
  )

  const toggleWorkoutTimer = { running: workoutTimer.pause, paused: workoutTimer.resume }[workoutTimer.status] ?? workoutTimer.start

  // Desktop's left side.
  function renderHomeRail() {
    const isRestDay = !historyDate && exercises.length === 0 && !effectiveDayCardioType
    const muscleItems = historyDate
      ? historyEntries.map((entry) => ({ id: entry.exercise_id, muscles: entry.live?.muscles }))
      : [...exercises, { id: 'cardio', muscles: CARDIO_MUSCLES[effectiveDayCardioType] }]
    const doneIds = historyDate
      ? historyEntries.filter((entry) => entry.completed).map((entry) => entry.exercise_id)
      : [...(isLivePlan ? completedExerciseIds : []), ...(cardioActivityCompleted ? ['cardio'] : [])]
    return (
      <aside className="home-rail">
        {homeBanner}
        {isDayReady && !historyLoading && (
          <DayMuscles
            title={isRestDay ? 'Rest day' : isLivePlan ? "Today's muscles" : `${selectedDay}'s muscles`}
            items={muscleItems}
            completedIds={new Set(doneIds)}
            sex={userSex}
          />
        )}
        {musicShelf}
      </aside>
    )
  }

  function renderWorkoutCard(item, extraProps) {
    return (
      <WorkoutCard
        key={item.id}
        exercise={item.name}
        sets={item.sets}
        reps={item.reps}
        weight={item.weight}
        description={item.description}
        bullets={item.bullets}
        adjustments={item.adjustments}
        videoId={item.video_id}
        duration={item.duration}
        category={item.category}
        photo={item.photo}
        muscles={item.muscles}
        sex={userSex}
        isOffline={isOffline}
        pendingFields={pendingFieldsFor(item.id)}
        onSave={(updates, changedFields) => updateExercise(item.id, updates, changedFields)}
        onSwap={(reason, otherText) => swapExercise(item.id, reason, otherText)}
        onChat={() => openChat(item)}
        onOpenTimer={() => openTimer(item)}
        completed={completedExerciseIds.has(item.id) && !isCaughtUpToday}
        onToggleComplete={isCaughtUpToday ? null : () => toggleCompleted(item.id)}
        isReverting={justRevertedIds.has(item.id)}
        {...extraProps}
      />
    )
  }

  return (
    <div className={`page ${view === 'chat' ? 'is-chat' : ''} ${view === 'timer' ? 'is-timer' : ''} ${view === 'editPlan' ? 'is-edit-plan' : ''} ${view === 'play' ? 'is-play' : ''} ${view === 'home' ? 'is-home' : ''} ${view === 'settings' ? 'is-settings' : ''}`} ref={pageRef}>
      {logoSparksActive && (
        // Nyan cat's prelude — replicates less/nyan-sparks.less's own
        // technique (layered gradient dashes forming a pixel sparkle,
        // stepped through frames, scrolling via the same "woosh" motion)
        // from https://github.com/cristurm/nyan-cat, recolored to accent.
        // pointer-events:none so the logo tap that stops it still lands.
        <div className="nyan-spark-overlay" aria-hidden="true">
          {Array.from({ length: 8 }).map((_, row) => (
            <div className="nyan-spark-row" key={row}>
              <span className="nyan-spark" />
              <span className="nyan-spark" />
              <span className="nyan-spark" />
              <span className="nyan-spark" />
            </div>
          ))}
        </div>
      )}
      {nyanCats.map((cat) => (
        // Sprite is hotlinked from nyan.cat's own hosting rather than a
        // file in this repo — nothing to store or redistribute here, the
        // browser fetches it live at view time (same pattern as the
        // streamed song below). Only the crossing is scripted here: the
        // runner is the single moving element, with the trail anchored to
        // its right edge, so the rainbow cannot drift out of sync with the
        // sprite no matter the duration. Size is a fixed constant; only
        // slot, vertical jitter, and speed vary per spawn (effect above).
        <div
          key={cat.id}
          className="nyan-cat-crossing"
          style={{ top: `${cat.top}%`, '--cross-duration': `${cat.duration}s` }}
          aria-hidden="true"
        >
          <div className="nyan-cat-runner">
            <div className="nyan-cat-trail">
              <div className="nyan-rainbow-wave nyan-wave-a" />
              <div className="nyan-rainbow-wave nyan-wave-b" />
            </div>
            <img src="https://www.nyan.cat/cats/original.gif" alt="" className="nyan-cat-sprite" />
          </div>
        </div>
      ))}
      <audio
        ref={nyanAudioRef}
        src="https://archive.org/download/NyanCatoriginal/Nyan%20Cat%20%5Boriginal%5D.mp3"
        loop
        preload="none"
      />
      {view !== 'editPlan' && (
      <header className={`page-header ${['chat', 'timer', 'play', 'workoutProfile', 'settings'].includes(view) ? '' : 'is-home'}`}>
        {['chat', 'timer', 'play', 'workoutProfile'].includes(view) ? (
          <>
            <button
              type="button"
              className="chat-back-btn"
              onClick={() => (view === 'workoutProfile' ? setView('settings') : window.history.back())}
              aria-label="Back"
            >
              <ChevronLeftIcon size={20} />
            </button>
            <div className="plan-picker">
              <span className="today is-static">
                {view === 'play'
                  ? dayTitles.get(effectiveDay) || effectiveDay
                  : view === 'timer' ? timerExercise?.name : view === 'workoutProfile' ? 'User Workout Profile' : chatExercise?.name}
              </span>
            </div>
            {view === 'play' && <div className="header-actions">{musicPicker}</div>}
          </>
        ) : (
          <>
        {view === 'settings' && !isWide && renderSettingsLogo()}

        {view === 'settings' ? (
          <div className="plan-picker">
            <div className="today is-static">
              <span className="today-main">Settings</span>
              {isOffline && (
                <div className="home-banner-minimized">
                  <span className="home-banner-icon" aria-hidden="true"><OfflineIcon size={20} /></span>
                  <span className="home-banner-minimized-title">Offline mode</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className={`plan-picker ${isWide ? '' : 'month-picker'}`}>
            <DayHeading
              className={`today ${isWide ? 'is-static' : ''}`}
              {...(!isWide && { type: 'button', onClick: toggleMonth, 'aria-haspopup': 'dialog', 'aria-expanded': monthOpen })}
            >
              <span className="today-main">
                {selectedDay}
                {!isWide && <ChevronDownIcon size={15} className={`today-chevron ${monthOpen ? 'is-open' : ''}`} />}
              </span>
              {isShowingCatchUp ? (
                <span className={`today-subtitle is-catchup ${catchUp.performed_date ? 'is-done' : ''}`}>
                  {catchUp.performed_date ? 'Caught up:' : 'Catching up:'}{isWide ? ' ' : <br />}{catchUpLabel}
                </span>
              ) : historyDate ? (
                <span className="today-subtitle">{formatHistoryDate(historyDate)}</span>
              ) : dayTitles.get(selectedDay) && (
                <span className="today-subtitle">{dayTitles.get(selectedDay)}</span>
              )}
            </DayHeading>

            {!isWide && monthOpen && monthPanel}
          </div>
        )}

        <div className="header-actions">
          {view !== 'settings' && musicPicker}
          {view !== 'settings' && (
            <div
              className={`streak-badge ${streak.current_streak > 0 && streak.current_streak === streak.longest_streak ? '' : 'is-inactive'}`}
              // Native title tooltip — desktop-hover only, no equivalent
              // surfaced on mobile yet (maybe a dedicated screen later).
              title={`${streak.current_streak ? `${streak.current_streak}-day streak` : 'No active streak'}\nBest streak: ${streak.longest_streak} day${streak.longest_streak === 1 ? '' : 's'}`}
              onMouseEnter={() => {
                if (streak.current_streak > 0 && streak.current_streak === streak.longest_streak) triggerFlameFlare()
              }}
            >
              {streakUndoTick ? (
                <span className="streak-number-viewport">
                  <span className="streak-number-roll is-tick-down">
                    <span className="streak-number streak-number-digit">{streakUndoTick.to}</span>
                    <span className="streak-number streak-number-digit">{streakUndoTick.from}</span>
                  </span>
                </span>
              ) : (
                <span className="streak-number">{streak.current_streak || 0}</span>
              )}
              <FlameIcon size={26} className={`streak-flame ${flameAnimating ? 'is-flaring' : ''}`} />
            </div>
          )}

          <button
            type="button"
            className={`settings-btn ${view === 'settings' ? 'is-active' : ''} ${settingsClosing ? 'is-closing' : ''} ${settingsOpening ? 'is-opening' : ''}`}
            onClick={toggleSettings}
            aria-label="Settings"
            aria-pressed={view === 'settings'}
          >
            <GearIcon size={28} />
          </button>
          {isWide && view === 'home' && (
            <UserMenu
              user={currentUser}
              sex={userSex}
              googlePicture={login?.picture}
              isOffline={isOffline}
              onLogOut={onLogOut}
            />
          )}
        </div>
          </>
        )}
      </header>
      )}

      <div key={view} className="view-content">
        {view === 'chat' ? (
          <ChatView exercise={chatExercise} isOffline={isOffline} onExerciseUpdated={updateExerciseFromChat} />
        ) : view === 'play' ? (
          <PlayView
            isWide={isWide}
            aside={musicShelf}
            isOffline={isOffline}
            items={exercises}
            completedIds={completedExerciseIds}
            laterIds={playLaterIds}
            current={playItem}
            onPick={pickInPlay}
            onLater={doLaterInPlay}
            onOpenTimer={openTimer}
            renderCard={(item, swipeToken) => renderWorkoutCard(item, {
              initiallyExpanded: true,
              cascadeToken: swipeToken,
              // Play mode has its own Timer button until the exercise is done.
              ...(!completedExerciseIds.has(item.id) && { onOpenTimer: undefined }),
              onToggleComplete: () => {
                if (completedExerciseIds.has(item.id)) setPlayPickedId(item.id)
                else moveOnInPlay(item.id)
                toggleCompleted(item.id)
              },
            })}
          />
        ) : view === 'timer' ? (
          <TimerView
            exercise={timerExercise}
            onComplete={() => {
              markCompleted(timerExercise.id)
              moveOnInPlay(timerExercise.id)
              window.history.back()
            }}
          />
        ) : view === 'settings' ? (
          renderSettings()
        ) : view === 'workoutProfile' ? (
          <WorkoutProfilePage
            beginnerMode={beginnerMode}
            onChangeBeginnerMode={(val) => {
              setBeginnerMode(val)
              localStorage.setItem(BEGINNER_MODE_STORAGE_KEY, String(val))
            }}
            isOffline={isOffline}
            currentUser={currentUser}
          />
        ) : view === 'editPlan' ? (
          <EditPlanView
            allExercises={allExercises}
            dayTitles={dayTitles}
            dayCardioTypes={dayCardioTypes}
            dayPlannedDurations={dayPlannedDurations}
            userId={currentUser?.id}
            userName={currentUser?.name}
            onSaved={() => setExercisesRefreshKey((k) => k + 1)}
            onDayTitleSaved={(day, title) => setDayTitles((prev) => new Map(prev).set(day, title))}
            onDayCardioSaved={(day, cardioType) => setDayCardioTypes((prev) => {
              const next = new Map(prev)
              if (cardioType) next.set(day, cardioType)
              else next.delete(day)
              return next
            })}
            onDayDurationSaved={(day, minutes) => setDayPlannedDurations((prev) => {
              const next = new Map(prev)
              if (minutes) next.set(day, minutes)
              else next.delete(day)
              return next
            })}
            onClose={() => setView('settings')}
            onRegeneratePlan={() => setRegenOpen(true)}
          />
        ) : (
          <div className="home">
          {isWide && renderHomeRail()}
          <main className="card-list">
            {!serverDown && (
              <WeekRow
                days={weekdays.map((day, index) => {
                  const iso = addDaysISO(weekStartISO, index)
                  // What was done that day, which may have been another day's workout.
                  const done = workoutLog.findLast((row) => row.performed_date === iso)
                  // Today also stands for the missed workout it offers to catch up on.
                  const planDay = day === today && catchUpWeekday ? catchUpWeekday : day
                  return {
                    day,
                    isToday: day === today,
                    hasWorkout: !!done || daysWithWorkouts.has(planDay),
                    cardioType: done ? done.cardio_type : dayCardioTypes.get(planDay),
                    state: workoutIndicators.get(iso),
                  }
                })}
                selected={historyDate && historyDate < weekStartISO ? null : selectedDay}
                onSelect={selectWeekday}
                month={isWide ? { isOpen: monthOpen, onToggle: toggleMonth, panel: monthPanel } : null}
              />
            )}
            {!isWide && !homeBannerMinimized && homeBanner}
            {historyDate ? (
              <>
                <button type="button" className="view-current-plan-btn" onClick={viewCurrentPlan}>
                  View current plan
                </button>
                {historyLoading && <p className="loading-message">Loading history...</p>}
                {!historyLoading && historyEntries.length === 0 && (
                  <div className="empty-day">
                    <ZzzIcon className="empty-day-zzz" />
                    <p className="empty-day-message">Nothing recorded for this day.</p>
                  </div>
                )}
                {!historyLoading && historyEntries.map((entry) => (
                  <HistoryWorkoutCard key={entry.exercise_id ?? entry.name} entry={entry} />
                ))}
              </>
            ) : (
              <>
            {!isWide && homeBannerMinimized && homeBanner}
            {isWide && isDayReady && !effectiveDayCardioType && !isPlayOver && (
              <PlayStrip next={upNextItem} doneCount={doneCount} totalCount={exercises.length} onPlay={openPlay} />
            )}
            {!isWide && isDayReady && !effectiveDayCardioType && !isPlayOver && (
              <div className="start-row">
                <span>{doneCount > 0 ? `${doneCount} of ${exercises.length} done` : `${exercises.length} exercise${exercises.length === 1 ? '' : 's'}`}</span>
                <button type="button" className="complete-workout-btn start-btn" onClick={openPlay}>
                  <PlayIcon size={14} />
                  {doneCount > 0 ? 'Continue' : 'Play'}
                </button>
              </div>
            )}
            {canViewRecordedWorkout && (
              <button type="button" className="view-current-plan-btn" onClick={viewRecordedWorkout}>
                View {formatRecordedWorkoutDate(selectedOccurrenceISO)}
              </button>
            )}
            {loading && <p className="loading-message">Loading exercises...</p>}
            {!loading && serverDown && (
              <div className="empty-day">
                <PlugOffIcon className="empty-day-zzz" size={80} />
                <p className="empty-day-message">
                  The server isn't responding.<br />This might be your lucky day!
                </p>
              </div>
            )}
            {!loading && !serverDown && showFreezeScreen && (
              <StreakFreezeNotice
                untilDate={streak.streak_freeze_until}
                onSuspend={suspendStreakFreezeNotice}
                onDeactivate={() => openSettings('freeze')}
              />
            )}
            {!loading && !serverDown && !showFreezeScreen && error && <p className="status-message">Couldn't load exercises: {error}</p>}
            {isWide && isDayReady && effectiveDayCardioType && (
              <CardioStrip
                name={CARDIO_TYPES[effectiveDayCardioType]}
                Icon={CardioActivityIcon}
                plannedMinutes={plannedMinutes}
                status={workoutTimer.status}
                time={formatTimerReadout(workoutTimer.elapsedMs)}
                progress={timerRingProgress}
                completed={cardioActivityCompleted}
                sessionText={cardioSession?.duration_sec ? formatSessionDuration(cardioSession.duration_sec) : ''}
                onPlay={toggleWorkoutTimer}
                onComplete={handleToggleCardioActivity}
              />
            )}
            {!isWide && isDayReady && effectiveDayCardioType && (
              <div className={`cardio-activity-card ${cardioActivityCompleted ? 'is-complete' : ''}`}>
                <span className="cardio-activity-ring-wrap">
                  {timerRingProgress != null && !cardioActivityCompleted && (
                    <svg className="cardio-activity-ring" viewBox="0 0 126 126" aria-hidden="true">
                      <circle className="cardio-activity-ring-track" cx="63" cy="63" r="60" />
                      <circle
                        className="cardio-activity-ring-progress"
                        cx="63"
                        cy="63"
                        r="60"
                        strokeDasharray={CARDIO_RING_CIRCUMFERENCE}
                        strokeDashoffset={CARDIO_RING_CIRCUMFERENCE * (1 - timerRingProgress)}
                      />
                    </svg>
                  )}
                  <span className="cardio-activity-icon-circle">
                    <CardioActivityIcon size={58} className="cardio-activity-icon" />
                  </span>
                </span>
                <span className="cardio-activity-type">{CARDIO_TYPES[effectiveDayCardioType]}</span>
                <CardioTimerSlot
                  text={
                    !cardioActivityCompleted && workoutTimer.status !== 'idle'
                      ? formatTimerReadout(workoutTimer.elapsedMs)
                      : cardioActivityCompleted && cardioSession?.duration_sec
                        ? formatSessionDuration(cardioSession.duration_sec)
                        : ''
                  }
                  paused={!cardioActivityCompleted && workoutTimer.status === 'paused'}
                />
                <div className="cardio-activity-actions">
                  {!cardioActivityCompleted && (
                    <button
                      type="button"
                      className="complete-workout-btn cardio-activity-play-btn"
                      onClick={toggleWorkoutTimer}
                    >
                      {workoutTimer.status === 'running' ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
                      {workoutTimer.status === 'running' ? 'Pause' : workoutTimer.status === 'paused' ? 'Resume' : 'Play'}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`complete-workout-btn cardio-activity-complete-btn ${cardioActivityCompleted ? 'is-active' : ''}`}
                    aria-pressed={cardioActivityCompleted}
                    onClick={handleToggleCardioActivity}
                  >
                    {cardioActivityCompleted ? <UncompleteIcon size={18} /> : <CompleteIcon size={18} />}
                    {cardioActivityCompleted ? 'Uncomplete' : 'Complete'}
                  </button>
                </div>
              </div>
            )}
            {!loading && !serverDown && !showFreezeScreen && !error && effectiveDayCardioType && exercises.length > 0 && (
              <div className="cardio-activity-separator" />
            )}
            {!loading && !serverDown && !showFreezeScreen && !error && !effectiveDayCardioType && exercises.length === 0 && (
              <div className="empty-day">
                <ZzzIcon className="empty-day-zzz" />
                <p className="empty-day-message">
                  This seems to be a rest day... Feeling a bit enthusiastic, are we?
                </p>
              </div>
            )}
            {!loading &&
              !serverDown &&
              !showFreezeScreen &&
              !error &&
              exercises.map((item, index) => renderWorkoutCard(item, {
                initiallyExpanded: item.id === chatReturnExerciseId,
                cascadeToken,
                cascadeIndex: index,
              }))}
            {isDayReady && exercises.length > 0 && !isCaughtUpToday && (() => {
              // On a cardio day "everything" includes the cardio entry above, not
              // just the stretches listed here.
              const allComplete = exercises.every((item) => completedExerciseIds.has(item.id))
                && (!effectiveDayCardioType || cardioActivityCompleted)
              const currentScheduledDate = isShowingCatchUp ? catchUp.scheduled_date : toISODate(new Date())
              const canUndo = allComplete
                && selectedDay === today
                && lastCompletionBatch?.scheduledDate === currentScheduledDate
                && lastCompletionBatch.ids.length > 0
              return (
                <div className="workout-actions">
                  {canUndo && (
                    <button
                      type="button"
                      className="workout-undo-btn"
                      onClick={handleUndoComplete}
                      aria-label="Undo completing workout"
                      title="Undo completing workout"
                    >
                      <UndoIcon size={18} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="complete-workout-btn"
                    onClick={() => {
                      // Kept across a cancelled log sheet so the undo batch still
                      // covers the stretches the first press ticked.
                      cascadeStartSnapshotRef.current ??= new Set(completedExerciseIds)
                      setCascadeItemId(playItem?.id)
                      setCascadeToken((t) => t + 1)
                      if (effectiveDayCardioType && !cardioActivityCompleted) startCardioCompletion()
                    }}
                    disabled={allComplete}
                  >
                    <CheckAllIcon size={20} />
                    Complete Workout
                  </button>
                </div>
              )
            })()}
              </>
            )}
          </main>
          </div>
        )}
      </div>

      {logSessionOpen && effectiveDayCardioType && (
        <LogSessionSheet
          activityLabel={CARDIO_TYPES[effectiveDayCardioType]}
          plannedMinutes={plannedMinutes}
          onSave={(session) => completeCardioFromSheet(session)}
          onSkip={() => completeCardioFromSheet(undefined)}
          onCancel={() => setLogSessionOpen(false)}
        />
      )}

      {regenOpen && (
        <RegeneratePlanModal
          beginnerMode={beginnerMode}
          onClose={() => setRegenOpen(false)}
          onGenerate={handleGenerate}
          onBeginnerChange={(val) => {
            setBeginnerMode(val)
            localStorage.setItem(BEGINNER_MODE_STORAGE_KEY, String(val))
          }}
        />
      )}

      {planGenerating && (
        <PlanGeneratingOverlay
          phase={planPhase}
          planStructure={planStructure}
        />
      )}

      {celebration && (
        <WorkoutCompleteCelebration
          message={celebration.message}
          oldStreak={celebration.oldStreak}
          newStreak={celebration.newStreak}
          isNewBest={celebration.isNewBest}
          onDone={() => setCelebration(null)}
        />
      )}
    </div>
  )
}

export default App
