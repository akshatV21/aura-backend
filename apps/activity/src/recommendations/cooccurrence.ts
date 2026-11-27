import { createHash } from 'node:crypto'

export interface TrackNeighbor {
  trackId: string
  score: number
}

export function computeCoOccurrence(
  userTracks: Map<string, Set<string>>,
  maxNeighbors = 20,
): Map<string, TrackNeighbor[]> {
  const trackListenerCount = new Map<string, number>()
  const pairCounts = new Map<string, Map<string, number>>()

  for (const tracks of userTracks.values()) {
    const list = Array.from(tracks)
    for (const trackId of list) {
      trackListenerCount.set(trackId, (trackListenerCount.get(trackId) ?? 0) + 1)
    }

    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]
        const b = list[j]
        if (a === b) continue

        let aMap = pairCounts.get(a)
        if (!aMap) {
          aMap = new Map()
          pairCounts.set(a, aMap)
        }
        aMap.set(b, (aMap.get(b) ?? 0) + 1)

        let bMap = pairCounts.get(b)
        if (!bMap) {
          bMap = new Map()
          pairCounts.set(b, bMap)
        }
        bMap.set(a, (bMap.get(a) ?? 0) + 1)
      }
    }
  }

  const result = new Map<string, TrackNeighbor[]>()

  for (const [trackId, neighbors] of pairCounts.entries()) {
    const countA = trackListenerCount.get(trackId) ?? 1
    const scored: TrackNeighbor[] = []

    for (const [otherId, coCount] of neighbors.entries()) {
      const countB = trackListenerCount.get(otherId) ?? 1
      const score = Number((coCount / Math.sqrt(countA * countB)).toFixed(4))
      scored.push({ trackId: otherId, score })
    }

    scored.sort((x, y) => y.score - x.score || x.trackId.localeCompare(y.trackId))
    result.set(trackId, scored.slice(0, maxNeighbors))
  }

  return result
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function deterministicShuffle<T>(items: readonly T[], seed: string): T[] {
  const copy = [...items]
  if (copy.length <= 1) return copy

  const digest = createHash('sha256').update(seed).digest()
  const rand = mulberry32(digest.readUInt32BE(0))

  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }

  return copy
}
