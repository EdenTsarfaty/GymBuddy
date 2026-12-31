import { apiFetch } from './apiFetch'

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)))
}

function isPushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

function post(path, body) {
  return apiFetch(`/api/push/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

// Requests notification permission and creates/reuses a push subscription for
// this device, then registers it with the backend. Returns false (without
// throwing) if this device can't get notifications: unsupported browser,
// denied permission, or an unreachable backend.
export async function subscribeToPush(userId) {
  if (!isPushSupported()) return false
  try {
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') return false

    const { publicKey } = await apiFetch(`/api/push/vapid-public-key`).then((r) => r.json())
    if (!publicKey) return false

    const registration = await navigator.serviceWorker.ready
    let subscription = await registration.pushManager.getSubscription()
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      })
    }

    await post('subscribe', { user_id: userId, subscription })
    return true
  } catch {
    return false
  }
}

async function getSubscription() {
  const registration = await navigator.serviceWorker.getRegistration()
  return registration?.pushManager.getSubscription()
}

// 'on', 'off', 'blocked', 'unsupported', or 'unknown' if the backend can't be
// asked. Having a subscription in the browser isn't enough to be 'on': the
// backend must also hold it for this user, or nothing is ever sent to it.
export async function getPushStatus(userId) {
  if (!isPushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  if (Notification.permission !== 'granted') return 'off'
  try {
    const subscription = await getSubscription()
    if (!subscription) return 'off'
    const res = await post('status', { user_id: userId, endpoint: subscription.endpoint })
    if (!res.ok) return 'unknown'
    const { registered } = await res.json()
    return registered ? 'on' : 'off'
  } catch {
    return 'unknown'
  }
}

// Stops this user's notifications on this device, for logging out.
export async function removePushRegistration(userId) {
  if (!isPushSupported()) return
  try {
    const subscription = await getSubscription()
    if (subscription) await post('unsubscribe', { user_id: userId, endpoint: subscription.endpoint })
  } catch {}
}

// Sends a notification to this device only. Resolves to whether it was sent.
export async function sendTestPush(userId) {
  try {
    const subscription = await getSubscription()
    if (!subscription) return false
    const res = await post('test', { user_id: userId, endpoint: subscription.endpoint })
    return res.ok
  } catch {
    return false
  }
}

// "this Pixel 10" where the browser shares the phone's model, otherwise
// "this iPhone" or "this browser (Chrome on Windows)". Browsers never reveal
// a computer's own name.
export async function describeDevice() {
  const ua = navigator.userAgent
  if (/iPhone/.test(ua)) return 'this iPhone'
  if (/iPad/.test(ua)) return 'this iPad'
  if (/Android/.test(ua)) {
    const details = await navigator.userAgentData?.getHighEntropyValues(['model']).catch(() => null)
    return `this ${details?.model || 'Android device'}`
  }
  const browser = [['Edg/', 'Edge'], ['OPR/', 'Opera'], ['Firefox/', 'Firefox'], ['Chrome/', 'Chrome'], ['Safari/', 'Safari']]
    .find(([token]) => ua.includes(token))?.[1]
  const system = [['Windows', 'Windows'], ['Mac OS', 'Mac'], ['CrOS', 'ChromeOS'], ['Linux', 'Linux']]
    .find(([token]) => ua.includes(token))?.[1]
  return browser && system ? `this browser (${browser} on ${system})` : 'this browser'
}
