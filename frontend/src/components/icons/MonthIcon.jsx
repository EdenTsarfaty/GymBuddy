// A solid calendar, as heavy as the workout icons beside it in the week row.
function MonthIcon({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd">
      <path d="M7 1.3a1.3 1.3 0 0 1 1.3 1.3v.9h7.4v-.9a1.3 1.3 0 0 1 2.6 0v.9h.7a3 3 0 0 1 3 3v12.7a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V6.5a3 3 0 0 1 3-3h.7v-.9A1.3 1.3 0 0 1 7 1.3ZM4.5 9.6v9.2a.9.9 0 0 0 .9.9h13.2a.9.9 0 0 0 .9-.9V9.6Z" />
      <rect x="6.5" y="11.6" width="4.8" height="2.6" rx="0.7" />
      <rect x="12.7" y="11.6" width="4.8" height="2.6" rx="0.7" />
      <rect x="6.5" y="15.5" width="4.8" height="2.6" rx="0.7" />
    </svg>
  )
}

export default MonthIcon
