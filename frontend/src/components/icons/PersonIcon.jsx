// Neutral companion to MaleIcon/FemaleIcon, for a user with no sex set.
function PersonIcon({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="48" cy="41" rx="21" ry="25" />
      <path d="M4 95.5v-3c0-12 9.5-20.5 22-20.5h4.5c5 4 11 6 17.5 6s12.5-2 17.5-6h4.5c12.5 0 22 8.5 22 20.5v3z" />
    </svg>
  )
}

export default PersonIcon
