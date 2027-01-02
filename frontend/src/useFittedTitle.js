import { useLayoutEffect, useRef } from 'react'

// Kept in step with .workout-card-title's default size in App.css.
const MAX_SIZE = 18
const MIN_SIZE = 13

function fitsInTwoLines(title) {
  if (title.scrollHeight > title.clientHeight + 1) return false
  // Exact widths: scrollWidth is rounded, and half a pixel too much is enough to
  // split a word.
  const text = document.createRange()
  text.selectNodeContents(title)
  return text.getBoundingClientRect().width <= title.getBoundingClientRect().width
}

function fit(title) {
  // Some opened cards have a size of their own, which --title-size doesn't change.
  title.style.setProperty('--title-size', `${MIN_SIZE}px`)
  const smallest = getComputedStyle(title).fontSize
  title.style.setProperty('--title-size', `${MAX_SIZE}px`)
  if (getComputedStyle(title).fontSize === smallest) return
  // Otherwise a word that's too wide is split instead of counting as not fitting.
  title.style.overflowWrap = 'normal'
  let size = MAX_SIZE
  while (size > MIN_SIZE && !fitsInTwoLines(title)) {
    size -= 1
    title.style.setProperty('--title-size', `${size}px`)
  }
  title.style.overflowWrap = ''
}

// Returns a ref for an exercise card's title. The title only gets smaller when
// its name doesn't fit on two lines at the normal size. `layoutKey` must change
// with anything that changes the space left for it, apart from the card's width.
export function useFittedTitle(layoutKey) {
  const ref = useRef(null)

  useLayoutEffect(() => {
    fit(ref.current)
  }, [layoutKey])

  useLayoutEffect(() => {
    const title = ref.current
    const card = title.closest('.workout-card')
    let isMounted = true
    let lastWidth = card.offsetWidth
    // Opening a card changes its height too, which doesn't matter here.
    const observer = new ResizeObserver(() => {
      if (card.offsetWidth === lastWidth) return
      lastWidth = card.offsetWidth
      fit(title)
    })
    observer.observe(card)
    document.fonts.ready.then(() => isMounted && fit(title))

    // A card that started out open is measured once its photo has shrunk.
    function handleTransitionEnd(e) {
      if (e.propertyName === 'width' && e.target.matches('.workout-card-photo-thumb')) fit(title)
    }
    card.addEventListener('transitionend', handleTransitionEnd)
    return () => {
      isMounted = false
      observer.disconnect()
      card.removeEventListener('transitionend', handleTransitionEnd)
    }
  }, [])

  return ref
}
