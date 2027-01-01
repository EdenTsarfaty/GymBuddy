import { apiFetch } from './apiFetch'

const LOAD_TIMEOUT_MS = 8000

// Some sites don't let other sites show their pictures, and some are too slow.
function loads(url) {
  return new Promise((resolve) => {
    const image = new Image()
    const timer = setTimeout(() => finish(false), LOAD_TIMEOUT_MS)
    function finish(isLoaded) {
      clearTimeout(timer)
      image.onload = null
      image.onerror = null
      if (!isLoaded) image.src = ''
      resolve(isLoaded)
    }
    image.onload = () => finish(true)
    image.onerror = () => finish(false)
    image.src = url
  })
}

async function findPicture(card) {
  const res = await apiFetch(`/api/exercises/${card.id}/photo/suggest`, { method: 'POST' })
  if (!res.ok) return null
  const { urls } = await res.json()
  for (const url of urls) {
    if (!(await loads(url))) continue
    const saved = await apiFetch(`/api/exercises/${card.id}/photo`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    })
    return saved.ok ? (await saved.json()).photo : null
  }
  return null
}

// Returns a function that gives a newly added card's exercise a picture, and
// returns the card with it. An exercise that has a picture keeps it, and one on
// several days is only searched once. Without a good picture the card comes back
// as it was: that's no reason for generating a plan to fail.
export function createPictureFinder() {
  const searches = new Map()
  return async (card) => {
    if (card.photo) return card
    if (!searches.has(card.saved_id)) searches.set(card.saved_id, findPicture(card).catch(() => null))
    return { ...card, photo: await searches.get(card.saved_id) }
  }
}
