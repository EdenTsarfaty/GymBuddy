import { useEffect, useState } from 'react'
import { describeDevice, getPushStatus, sendTestPush, subscribeToPush } from './push'

// Whether this device gets the user's notifications, and what can be done about it.
export function usePushStatus(userId) {
  const [status, setStatus] = useState(null)
  const [device, setDevice] = useState('this device')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('')

  useEffect(() => {
    let ignore = false
    Promise.all([getPushStatus(userId), describeDevice()]).then(([nextStatus, nextDevice]) => {
      if (ignore) return
      setStatus(nextStatus)
      setDevice(nextDevice)
    })
    return () => { ignore = true }
  }, [userId])

  // For when a reminder is turned on: this device should then get it too.
  function turnOnIfPossible() {
    if (!busy && !['on', 'blocked', 'unsupported'].includes(status)) turnOn()
  }

  async function turnOn() {
    setBusy(true)
    setResult('')
    const subscribed = await subscribeToPush(userId)
    const nextStatus = await getPushStatus(userId)
    setStatus(nextStatus)
    if (!subscribed && nextStatus !== 'blocked') setResult("Couldn't turn them on.")
    setBusy(false)
  }

  async function sendTest() {
    setBusy(true)
    setResult('')
    const sent = await sendTestPush(userId)
    setStatus(await getPushStatus(userId))
    setResult(sent ? 'Sent. It should arrive in a few seconds.' : "The test couldn't be sent.")
    setBusy(false)
  }

  return { status, device, busy, result, turnOn, turnOnIfPossible, sendTest }
}
