const MAP_URI_REGEX = /^(#EXT-X-MAP:[^\r\n]*URI=")([^"]+)(".*)$/
const VARIANT_PATH_REGEX = /^([a-z0-9]+)\/index\.m3u8$/i

export function extractPlaylistAssets(m3u8: string): string[] {
  const assets = new Set<string>()
  const lines = m3u8.split(/\r?\n/)

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue

    const mapMatch = line.match(MAP_URI_REGEX)
    if (mapMatch) {
      assets.add(mapMatch[2])
      continue
    }

    if (!line.startsWith('#')) {
      assets.add(line)
    }
  }

  return Array.from(assets)
}

export function rewriteVariantPlaylist(m3u8: string, signedUrlByFilename: Map<string, string>): string {
  const lines = m3u8.split(/\r?\n/)

  const rewritten = lines.map(rawLine => {
    const line = rawLine.trim()
    if (!line) return rawLine

    const mapMatch = line.match(MAP_URI_REGEX)
    if (mapMatch) {
      const signed = signedUrlByFilename.get(mapMatch[2])
      return signed ? `${mapMatch[1]}${signed}${mapMatch[3]}` : rawLine
    }

    if (!line.startsWith('#')) {
      return signedUrlByFilename.get(line) ?? rawLine
    }

    return rawLine
  })

  return rewritten.join('\n')
}

export function rewriteMasterPlaylist(m3u8: string, trackId: string): string {
  const encodedTrackId = encodeURIComponent(trackId)
  const lines = m3u8.split(/\r?\n/)

  const rewritten = lines.map(rawLine => {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) return rawLine

    const match = line.match(VARIANT_PATH_REGEX)
    if (match) {
      return `index.m3u8?trackId=${encodedTrackId}&quality=${encodeURIComponent(match[1])}`
    }

    return rawLine
  })

  return rewritten.join('\n')
}
