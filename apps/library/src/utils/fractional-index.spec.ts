import { generateKeyBetween, generateNKeysBetween } from './fractional-index'

describe('Fractional indexing', () => {
  it('generates valid strictly ordered initial and appended keys', () => {
    const keys = generateNKeysBetween(null, null, 5)
    expect(keys).toHaveLength(5)
    for (let i = 1; i < keys.length; i++) {
      expect(keys[i - 1] < keys[i]).toBe(true)
    }
    expect(keys.every(k => !k.endsWith('0'))).toBe(true)
  })

  it('inserts repeatedly between adjacent keys including z and 0-prefixed boundaries', () => {
    const cases: Array<[string | null, string | null]> = [
      [null, '1'],
      ['0y', '1'],
      ['0z', '1'],
      ['z', null],
      ['a', 'ab'],
      ['0i', '0j'],
    ]

    for (const [a, b] of cases) {
      const mid = generateKeyBetween(a, b)
      expect(mid.endsWith('0')).toBe(false)
      if (a !== null) expect(a < mid).toBe(true)
      if (b !== null) expect(mid < b).toBe(true)
    }
  })

  it('survives 100 consecutive prepends without collisions or trailing zeros', () => {
    let first: string | null = 'i'
    const seen = new Set<string>(['i'])

    for (let i = 0; i < 100; i++) {
      const next = generateKeyBetween(null, first)
      expect(next < first).toBe(true)
      expect(next.endsWith('0')).toBe(false)
      expect(seen.has(next)).toBe(false)
      seen.add(next)
      first = next
    }
  })

  it('throws when bounds are out of order', () => {
    expect(() => generateKeyBetween('b', 'a')).toThrow()
    expect(() => generateKeyBetween('a', 'a')).toThrow()
  })
})
