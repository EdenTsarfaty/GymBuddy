// A card places a saved exercise on a day, and every card with the same
// saved_id shows the same exercise (see backend/src/savedExercises.js). These
// keep the local copies of those cards in step without a refetch.

const PER_CARD_FIELDS = ['id', '_key', 'day', 'sort_order', 'deleted_at']

// Two names are the same exercise when these match. Kept in sync by hand with
// nameKey in backend/src/savedExercises.js, which has the final say.
export function nameKey(name) {
  return words(name).sort().join(' ') || name.trim().toLowerCase()
}

function words(text) {
  return text.normalize('NFKC').toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) || []
}

// The saved exercises to suggest for what's typed, in any word order: "curl
// leg" finds Seated Leg Curl.
export function searchSaved(saved, query) {
  const typed = words(query)
  if (typed.length === 0) return []
  return saved.filter(({ name }) => {
    const nameWords = words(name)
    return typed.every((t) => nameWords.some((word) => word.startsWith(t) || `${word}s` === t))
  })
}

export function isSameExercise(a, b) {
  if (a.saved_id != null && a.saved_id === b.saved_id) return true
  return a.id != null && a.id === b.id
}

// Applies `updates` to every card of the exercise that `card` shows.
export function updateShared(cards, card, updates) {
  return cards.map((item) => (isSameExercise(item, card) ? { ...item, ...updates } : item))
}

// Takes in one card as the server returned it: replaces that card (it may now
// be a different exercise) and brings its exercise's other cards up to date.
export function applyServerCard(cards, updated) {
  const shared = { ...updated }
  for (const field of PER_CARD_FIELDS) delete shared[field]
  return cards.map((item) => {
    if (item.id === updated.id) return updated
    return isSameExercise(item, updated) ? { ...item, ...shared } : item
  })
}
