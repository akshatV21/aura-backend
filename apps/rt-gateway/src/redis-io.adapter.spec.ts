import { parseCorsOrigins } from './redis-io.adapter'

describe('parseCorsOrigins', () => {
  it('parses comma-separated origins and trims whitespace', () => {
    expect(parseCorsOrigins(' http://localhost:3000 , https://aura.example.com ', 'production')).toEqual([
      'http://localhost:3000',
      'https://aura.example.com',
    ])
  })

  it('ignores empty entries between commas', () => {
    expect(parseCorsOrigins('https://a.example.com, , ,https://b.example.com', 'development')).toEqual([
      'https://a.example.com',
      'https://b.example.com',
    ])
  })

  it('returns true when unset or empty in non-production environments', () => {
    expect(parseCorsOrigins(undefined, 'development')).toBe(true)
    expect(parseCorsOrigins('   ', 'test')).toBe(true)
    expect(parseCorsOrigins(undefined, undefined)).toBe(true)
  })

  it('returns false when unset or empty in production', () => {
    expect(parseCorsOrigins(undefined, 'production')).toBe(false)
    expect(parseCorsOrigins('', 'production')).toBe(false)
  })
})
