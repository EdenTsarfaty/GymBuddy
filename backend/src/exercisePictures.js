const exercisePhotos = require('./exercisePhotos')
const { rankExercisePictures } = require('./openai')

// Finding pictures of exercises on the web, through Serper.dev's image search.

const SEARCH_TIMEOUT_MS = 10 * 1000
const THUMBNAIL_TIMEOUT_MS = 5 * 1000

const isConfigured = () => !!process.env.SERPER_API_KEY

// Serper doesn't say what format a picture is, so this goes by its address. An
// extensionless GIF slips through, which only costs it its place in the order.
const isGif = (url) => /\.gif(\?|$)/i.test(url || '')

// Only returns addresses for the app to show: the pictures themselves are never
// fetched from here (see exercisePhotos.isValidPhotoUrl for why).
async function searchPictures(query) {
  const res = await fetch('https://google.serper.dev/images', {
    method: 'POST',
    headers: { 'X-API-KEY': process.env.SERPER_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: query, num: 10, safe: 'active' }),
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`Serper returned ${res.status}`)
  const data = await res.json()
  return (data.images || []).map((item) => ({
    url: item.imageUrl,
    thumbnailUrl: item.thumbnailUrl || item.imageUrl,
    title: item.title || '',
    isGif: isGif(item.imageUrl),
  }))
}

// Google's own small copy of a picture is the only thing fetched here. Any
// other address could lead into the local network.
async function fetchThumbnail(url) {
  try {
    const { protocol, hostname } = new URL(url)
    if (protocol !== 'https:' || !/^encrypted-tbn\d\.gstatic\.com$/.test(hostname)) return null
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(THUMBNAIL_TIMEOUT_MS) })
    if (!res.ok) return null
    const jpeg = await exercisePhotos.reencodeForAnalysis(Buffer.from(await res.arrayBuffer()))
    return jpeg && `data:image/jpeg;base64,${jpeg.toString('base64')}`
  } catch {
    return null
  }
}

// Addresses of pictures that show this exercise, best first. Empty when none of
// those found are good enough. Whether one still loads is for the app to check.
async function suggestPictures({ name, category, description }) {
  const found = (await searchPictures(`${name} exercise gif`)).filter(({ url }) => exercisePhotos.isValidPhotoUrl(url))
  const candidates = (await Promise.all(
    found.map(async (picture) => ({ ...picture, image: await fetchThumbnail(picture.thumbnailUrl) })),
  )).filter(({ image }) => image)
  if (candidates.length === 0) return []
  const ranking = await rankExercisePictures({ name, category, description }, candidates)
  return ranking.map((index) => candidates[index].url)
}

module.exports = { isConfigured, searchPictures, suggestPictures }
