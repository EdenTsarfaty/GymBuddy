import Switch from './Switch'

// A label with an on/off switch, for the Regenerate windows.
function ToggleRow({ label, isOn, onChange }) {
  return (
    <div className="regen-row">
      <span className="regen-label">{label}</span>
      <Switch label={label} isOn={isOn} onChange={onChange} />
    </div>
  )
}

export default ToggleRow
