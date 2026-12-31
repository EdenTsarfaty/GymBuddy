// Resolves a pasted music link into {type, title, thumbnail_url} for display
// in the home header's music-provider grid. Only Spotify exists today, but
// this is written as a provider dispatch (resolveMusicLink keyed by
// provider id) rather than a single Spotify-only function, so a future
// provider is just another case here — nothing upstream needs to change.

// Every address a Spotify link may pass through. spotify.link short links go
// by way of spotify.app.link.
const SPOTIFY_ORIGINS = new Map([
  ['open.spotify.com', 'https://open.spotify.com'],
  ['spotify.link', 'https://spotify.link'],
  ['spotify.app.link', 'https://spotify.app.link'],
])
const MAX_REDIRECTS = 5
const SPOTIFY_TYPES = new Set(['track', 'album', 'artist', 'playlist', 'show', 'episode'])

class MusicLinkError extends Error {}

// Rebuilds the link on one of the fixed origins above, so the server can only
// ever call Spotify. Returns null for any other address.
function toSpotifyUrl(parsed) {
  const origin = SPOTIFY_ORIGINS.get(parsed.hostname)
  if (!origin || parsed.port) return null
  return `${origin}${parsed.pathname}${parsed.search}`
}

// Follows redirects one at a time instead of leaving it to fetch(), which
// would go wherever a redirect points, including this app's own network.
async function followSpotifyLink(startUrl) {
  let url = startUrl
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const res = await fetch(url, { redirect: 'manual' })
    await res.body?.cancel()
    const location = res.headers.get('location')
    if (res.status < 300 || res.status >= 400 || !location) {
      if (!res.ok) throw new MusicLinkError('Could not read that link from Spotify.')
      return url
    }
    url = toSpotifyUrl(new URL(location, url))
    if (!url) throw new MusicLinkError('That link leads outside Spotify.')
  }
  throw new MusicLinkError('Could not read that link from Spotify.')
}

async function resolveSpotifyLink(url) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    throw new MusicLinkError('That doesn\'t look like a valid link.')
  }
  const spotifyUrl = toSpotifyUrl(parsed)
  if (!spotifyUrl) {
    throw new MusicLinkError('That doesn\'t look like a Spotify link.')
  }

  let resolvedUrl
  try {
    resolvedUrl = await followSpotifyLink(spotifyUrl)
  } catch (err) {
    if (err instanceof MusicLinkError) throw err
    throw new MusicLinkError('Could not reach Spotify.')
  }

  const pathParts = new URL(resolvedUrl).pathname.split('/').filter(Boolean)
  const type = pathParts.find((part) => SPOTIFY_TYPES.has(part))
  if (!type) {
    throw new MusicLinkError('That link isn\'t a track, album, playlist, artist, or show.')
  }

  const oembedRes = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(resolvedUrl)}`)
  if (!oembedRes.ok) {
    throw new MusicLinkError('Spotify couldn\'t find anything at that link.')
  }
  const oembed = await oembedRes.json()

  return {
    type,
    title: oembed.title || null,
    thumbnail_url: oembed.thumbnail_url || null,
    resolvedUrl,
  }
}

const RESOLVERS = new Map([
  ['spotify', resolveSpotifyLink],
])

async function resolveMusicLink(provider, url) {
  const resolver = RESOLVERS.get(provider)
  if (!resolver) throw new MusicLinkError(`Unsupported music provider: ${provider}`)
  return resolver(url)
}

module.exports = { resolveMusicLink, MusicLinkError }
