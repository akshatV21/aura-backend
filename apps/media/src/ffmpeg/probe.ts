import { MAX_AUDIO_DURATION_MS } from '../utils/constants'
import { runCommand } from './exec'

export interface AudioProbeResult {
  durationMs: number
  codec: string
  sampleRate: number
  channels: number
  bitrate: number | null
}

interface RawFfprobeOutput {
  streams?: Array<{
    codec_type?: string
    codec_name?: string
    sample_rate?: string
    channels?: number
    bit_rate?: string
    duration?: string
  }>
  format?: {
    duration?: string
    bit_rate?: string
  }
}

export function parseProbeOutput(stdout: string): AudioProbeResult {
  const parsed = JSON.parse(stdout) as RawFfprobeOutput
  const audioStream = parsed.streams?.find(s => s.codec_type === 'audio')
  if (!audioStream) {
    throw new Error('No audio stream found in uploaded file.')
  }

  const durationRaw = Number(parsed.format?.duration ?? audioStream.duration)
  if (!Number.isFinite(durationRaw) || durationRaw <= 0) {
    throw new Error('Audio duration could not be determined.')
  }

  const durationMs = Math.round(durationRaw * 1000)
  if (durationMs > MAX_AUDIO_DURATION_MS) {
    throw new Error(`Audio duration (${durationMs}ms) exceeds maximum allowed (${MAX_AUDIO_DURATION_MS}ms).`)
  }

  const sampleRate = Number(audioStream.sample_rate)
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new Error('Invalid audio sample rate.')
  }

  const rawBitrate = Number(audioStream.bit_rate ?? parsed.format?.bit_rate)

  return {
    durationMs,
    codec: audioStream.codec_name ?? 'unknown',
    sampleRate,
    channels: audioStream.channels ?? 2,
    bitrate: Number.isFinite(rawBitrate) && rawBitrate > 0 ? rawBitrate : null,
  }
}

export async function probeAudio(filePath: string): Promise<AudioProbeResult> {
  const { stdout } = await runCommand('ffprobe', [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    filePath,
  ])
  return parseProbeOutput(stdout)
}
