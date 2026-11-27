export const MAX_SEARCH_TOKENS = 8

export function buildPrefixTsQuery(raw: string): string | null {
  const cleaned = raw.replace(/[&|!:*()'\\<>]/g, ' ').trim()
  if (!cleaned) return null

  const tokens = cleaned
    .split(/\s+/)
    .map(t => t.trim())
    .filter(Boolean)
    .slice(0, MAX_SEARCH_TOKENS)

  if (tokens.length === 0) return null

  return tokens.map(token => `${token}:*`).join(' & ')
}

export function escapeLikePattern(raw: string): string {
  const escaped = raw.replace(/[\\%_]/g, ch => `\\${ch}`)
  return `%${escaped}%`
}
