import { useSyncExternalStore } from 'react'

const query = window.matchMedia('(min-width: 1180px)')
let isWide = query.matches
const listeners = new Set()

// HomeWide.css goes by this class instead of a media query of its own: around
// the limit the two could disagree, and the page then got half of each layout.
function update() {
  isWide = query.matches
  document.documentElement.classList.toggle('is-wide', isWide)
  listeners.forEach((listener) => listener())
}

update()
query.addEventListener('change', update)
// Some size changes don't send the event above.
window.addEventListener('resize', () => { if (query.matches !== isWide) update() })

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Whether there's room for the desktop layout.
export function useIsWide() {
  return useSyncExternalStore(subscribe, () => isWide)
}
