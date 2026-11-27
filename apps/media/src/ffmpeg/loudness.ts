import { runCommand } from './exec'

export function parseLoudnessOutput(stderr: string): number {
  const matches = [...stderr.matchAll(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/g)]
  if (matches.length === 0) return -14.0

  const last = Number(matches[matches.length - 1][1])
  if (!Number.isFinite(last) || last < -70) return -14.0

  return Number(last.toFixed(2))
}

export async function measureLoudness(filePath: string): Promise<number> {
  const { stderr } = await runCommand('ffmpeg', [
    '-nostdin',
    '-i',
    filePath,
    '-af',
    'ebur128=framelog=quiet',
    '-f',
    'null',
    '-',
  ])
  return parseLoudnessOutput(stderr)
}
