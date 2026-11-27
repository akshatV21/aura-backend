export function serializeTrack<T extends { playCount: bigint | number }>(
  track: T,
): Omit<T, 'playCount'> & { playCount: number } {
  return {
    ...track,
    playCount: Number(track.playCount),
  }
}

export function serializeTrackWithLiked<T extends { playCount: bigint | number; likedBy?: unknown[] }>(
  track: T,
): Omit<T, 'playCount' | 'likedBy'> & { playCount: number; isLiked: boolean } {
  const { likedBy, playCount, ...rest } = track
  return {
    ...rest,
    playCount: Number(playCount),
    isLiked: (likedBy?.length ?? 0) > 0,
  }
}
