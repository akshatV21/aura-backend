export function serializeTrack<T extends { playCount: bigint | number }>(
  track: T,
): Omit<T, 'playCount'> & { playCount: number } {
  return {
    ...track,
    playCount: Number(track.playCount),
  }
}
