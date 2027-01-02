const PUSH_STATUS_TEXT = {
  on: (device) => `Notifications are on for ${device}.`,
  off: (device) => <>Notifications are <strong>not</strong> on for {device}.</>,
  blocked: (device) => `Notifications are blocked on ${device}.`,
  unsupported: (device) => `Notifications aren't available on ${device}.`,
  unknown: (device) => `Couldn't check notifications for ${device}.`,
}

function PushStatus({ status, device, busy, result, turnOn, sendTest }) {
  return (
    <div className="push-status" role="status">
      <span className={`push-status-text ${status ? `is-${status}` : ''}`}>
        {status ? PUSH_STATUS_TEXT[status](device) : 'Checking notifications…'}
      </span>
      {status === 'off' && (
        <button type="button" className="push-status-link" onClick={turnOn} disabled={busy}>
          Press here to turn them on
        </button>
      )}
      {status === 'on' && (
        <button type="button" className="push-status-link" onClick={sendTest} disabled={busy}>
          Send a test notification
        </button>
      )}
      {result && <span className="push-status-result">{result}</span>}
    </div>
  )
}

export default PushStatus
