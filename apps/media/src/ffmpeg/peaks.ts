import { runCommandBuffer } from './exec'

export function computePeaksFromPcm(pcm: Buffer, bucketCount = 200): number[] {
  const totalSamples = Math.floor(pcm.length / 2)
  if (totalSamples === 0 || bucketCount <= 0) {
    return new Array<number>(Math.max(bucketCount, 0)).fill(0)
  }

  const rawPeaks = new Array<number>(bucketCount).fill(0)
  const samplesPerBucket = totalSamples / bucketCount
  let maxPeak = 0

  for (let i = 0; i < bucketCount; i++) {
    const start = Math.floor(i * samplesPerBucket)
    const end = Math.min(totalSamples, Math.max(start + 1, Math.floor((i + 1) * samplesPerBucket)))

    let bucketPeak = 0
    for (let s = start; s < end; s++) {
      const val = Math.abs(pcm.readInt16LE(s * 2))
      if (val > bucketPeak) bucketPeak = val
    }

    rawPeaks[i] = bucketPeak
    if (bucketPeak > maxPeak) maxPeak = bucketPeak
  }

  if (maxPeak === 0) return rawPeaks

  return rawPeaks.map(p => Number((p / maxPeak).toFixed(3)))
}

export async function generateWaveformPeaks(filePath: string, bucketCount = 200): Promise<number[]> {
  const pcm = await runCommandBuffer('ffmpeg', [
    '-nostdin',
    '-i',
    filePath,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '8000',
    '-f',
    's16le',
    'pipe:1',
  ])

  return computePeaksFromPcm(pcm, bucketCount)
}
