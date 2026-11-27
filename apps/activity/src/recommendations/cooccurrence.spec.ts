import { computeCoOccurrence, deterministicShuffle } from './cooccurrence'

describe('Co-occurrence & deterministic shuffle', () => {
  it('computes cosine similarity scores sorted descending', () => {
    const userTracks = new Map<string, Set<string>>([
      ['u1', new Set(['t1', 't2', 't3'])],
      ['u2', new Set(['t1', 't2'])],
      ['u3', new Set(['t1', 't4'])],
    ])

    const map = computeCoOccurrence(userTracks, 10)
    const t1Neighbors = map.get('t1') ?? []

    expect(t1Neighbors[0].trackId).toBe('t2')
    expect(t1Neighbors[0].score).toBeCloseTo(2 / Math.sqrt(3 * 2), 3)
  })

  it('shuffles deterministically for the same seed and differs across seeds', () => {
    const input = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    const run1 = deterministicShuffle(input, 'user_1:20261126')
    const run2 = deterministicShuffle(input, 'user_1:20261126')
    const otherDay = deterministicShuffle(input, 'user_1:20261127')

    expect(run1).toEqual(run2)
    expect(new Set(run1)).toEqual(new Set(input))
    expect(run1).not.toEqual(otherDay)
  })
})
