import BugIcon from './icons/BugIcon'

// `logo` is only passed on desktop.
function SettingsAbout({ logo, version, reportBugUrl }) {
  return (
    <div className="settings-about">
      {logo}
      <a className="settings-about-app" href="https://github.com/EdenTsarfaty/GymBuddy" target="_blank" rel="noopener noreferrer">
        <span>GymBuddy</span> <span>{version}</span>
      </a>
      <a className="settings-about-bug" href={reportBugUrl} target="_blank" rel="noopener noreferrer">
        <BugIcon size={15} />
        Report a bug
      </a>
    </div>
  )
}

export default SettingsAbout
