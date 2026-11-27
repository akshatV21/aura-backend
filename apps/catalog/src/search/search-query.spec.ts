import { MAX_SEARCH_TOKENS, buildPrefixTsQuery, escapeLikePattern } from './search-query'

describe('search-query helpers', () => {
  it('builds prefix AND tsquery tokens while stripping unsafe tsquery operators', () => {
    expect(buildPrefixTsQuery('Daft Punk!')).toBe('Daft:* & Punk:*')
    expect(buildPrefixTsQuery('rock & roll | (live):*')).toBe('rock:* & roll:* & live:*')
    expect(buildPrefixTsQuery('!!! &&&')).toBeNull()
  })

  it('caps search tokens to MAX_SEARCH_TOKENS', () => {
    const query = Array.from({ length: 12 }, (_, i) => `word${i}`).join(' ')
    const result = buildPrefixTsQuery(query)
    expect(result?.split(' & ')).toHaveLength(MAX_SEARCH_TOKENS)
  })

  it('escapes LIKE wildcard characters', () => {
    expect(escapeLikePattern('100%_real\\mix')).toBe('%100\\%\\_real\\\\mix%')
  })
})
