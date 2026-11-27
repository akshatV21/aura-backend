import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runCommand } from './exec'

export interface BitrateSpec {
  label: string
  kbps: number
  bandwidth: number
}

export interface HlsGeneratedFile {
  localPath: string
  relativePath: string
  contentType: string
}

export const ALLOWED_BITRATES: Record<string, number> = {
  '64k': 64,
  '96k': 96,
  '128k': 128,
  '192k': 192,
  '256k': 256,
  '320k': 320,
}

export function parseBitrates(raw?: string): BitrateSpec[] {
  const tokens = (raw ?? '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean)

  if (tokens.length === 0) {
    return [{ label: '128k', kbps: 128, bandwidth: 128_000 }]
  }

  const seen = new Set<string>()
  const specs: BitrateSpec[] = []

  for (const label of tokens) {
    const kbps = ALLOWED_BITRATES[label]
    if (!kbps) {
      throw new Error(`Unsupported HLS bitrate '${label}'. Allowed: ${Object.keys(ALLOWED_BITRATES).join(', ')}`)
    }
    if (!seen.has(label)) {
      seen.add(label)
      specs.push({ label, kbps, bandwidth: kbps * 1000 })
    }
  }

  return specs.sort((a, b) => a.kbps - b.kbps)
}

export function buildMasterPlaylist(bitrates: BitrateSpec[]): string {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:7']
  for (const spec of bitrates) {
    lines.push(`#EXT-X-STREAM-INF:BANDWIDTH=${spec.bandwidth},CODECS="mp4a.40.2"`)
    lines.push(`${spec.label}/index.m3u8`)
  }
  return `${lines.join('\n')}\n`
}

export async function transcodeToHls(
  inputPath: string,
  outDir: string,
  bitrates: BitrateSpec[],
): Promise<{ masterRelativePath: string; files: HlsGeneratedFile[] }> {
  const files: HlsGeneratedFile[] = []

  for (const spec of bitrates) {
    const renditionDir = join(outDir, spec.label)
    await mkdir(renditionDir, { recursive: true })

    await runCommand('ffmpeg', [
      '-nostdin',
      '-y',
      '-i',
      inputPath,
      '-vn',
      '-c:a',
      'aac',
      '-b:a',
      spec.label,
      '-ac',
      '2',
      '-ar',
      '44100',
      '-hls_time',
      '6',
      '-hls_playlist_type',
      'vod',
      '-hls_segment_type',
      'fmp4',
      '-hls_fmp4_init_filename',
      'init.mp4',
      '-hls_segment_filename',
      join(renditionDir, 'seg_%03d.m4s'),
      join(renditionDir, 'index.m3u8'),
    ])

    const entries = await readdir(renditionDir)
    for (const entry of entries) {
      const contentType = entry.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'audio/mp4'
      files.push({
        localPath: join(renditionDir, entry),
        relativePath: `${spec.label}/${entry}`,
        contentType,
      })
    }
  }

  const masterLocalPath = join(outDir, 'master.m3u8')
  await writeFile(masterLocalPath, buildMasterPlaylist(bitrates), 'utf8')
  files.push({
    localPath: masterLocalPath,
    relativePath: 'master.m3u8',
    contentType: 'application/vnd.apple.mpegurl',
  })

  return { masterRelativePath: 'master.m3u8', files }
}
