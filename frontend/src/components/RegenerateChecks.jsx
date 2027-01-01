import StretchIcon from './icons/StretchIcon'
import TreadmillIcon from './icons/TreadmillIcon'
import ToggleRow from './ToggleRow'

const CHECKS = [
  { key: 'includeWarmUp', label: 'Warm up', Icon: TreadmillIcon },
  { key: 'includeStretch', label: 'Stretch', Icon: StretchIcon },
]

// What to include, in both Regenerate plan and Regenerate day.
function RegenerateChecks({ checks, onChange }) {
  return (
    <>
      <div className="regen-row regen-row-checks">
        {CHECKS.map(({ key, label, Icon }) => (
          <label key={key} className={`regen-check ${checks[key] ? 'is-checked' : ''}`}>
            <input
              type="checkbox"
              checked={checks[key]}
              onChange={() => onChange({ ...checks, [key]: !checks[key] })}
            />
            <span className="regen-check-box" aria-hidden="true" />
            <Icon size={24} />
            <span className="regen-check-label">{label}</span>
          </label>
        ))}
      </div>
      <ToggleRow
        label="Add exercise photos"
        isOn={checks.includePictures}
        onChange={(includePictures) => onChange({ ...checks, includePictures })}
      />
    </>
  )
}

export default RegenerateChecks
