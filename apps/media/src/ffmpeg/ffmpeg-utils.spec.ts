import { buildMasterPlaylist, parseBitrates } from './hls'
import { parseLoudnessOutput } from './loudness'
import { computePeaksFromPcm } from './peaks'
import { parseProbeOutput } from './probe'
import { isSupportedAudioBuffer } from '../utils/magic'

describe('FFmpeg & Media utilities', () => {
  describe('parseBitrates', () => {
    it('parses, deduplicates, and sorts bitrates ascending', () => {
      const specs = parseBitrates('256k, 64k, 128k, 128k')
      expect(specs).toEqual([
        { label: '64k', kbps: 64, bandwidth: 64_000 },
        { label: '128k', kbps: 128, bandwidth: 128_000 },
        { label: '256k', kbps: 256, bandwidth: 256_000 },
      ])
    })

    it('defaults to 128k when empty', () => {
      expect(parseBitrates('')).toEqual([{ label: '128k', kbps: 128, bandwidth: 128_000 }])
    })

    it('throws on unsupported bitrate', () => {
      expect(() => parseBitrates('128k,999k')).toThrow(/Unsupported HLS bitrate/)
    })
  })

  describe('buildMasterPlaylist', () => {
    it('builds valid HLS v7 master playlist', () => {
      const m3u8 = buildMasterPlaylist(parseBitrates('64k,128k'))
      expect(m3u8).toContain('#EXTM3U')
      expect(m3u8).toContain('#EXT-X-VERSION:7')
      expect(m3u8).toContain('BANDWIDTH=64000,CODECS="mp4a.40.2"')
      expect(m3u8).toContain('64k/index.m3u8')
      expect(m3u8).toContain('128k/index.m3u8')
    })
  })

  describe('parseProbeOutput', () => {
    it('extracts durationMs, codec, sampleRate, and channels', () => {
      const res = parseProbeOutput(
        JSON.stringify({
          format: { duration: '185.42', bit_rate: '320000' },
          streams: [{ codec_type: 'audio', codec_name: 'mp3', sample_rate: '44100', channels: 2 }],
        }),
      )
      expect(res).toEqual({
        durationMs: 185_420,
        codec: 'mp3',
        sampleRate: 44_100,
        channels: 2,
        bitrate: 320_000,
      })
    })

    it('rejects files exceeding max duration', () => {
      expect(() =>
        parseProbeOutput(
          JSON.stringify({
            format: { duration: '3600' },
            streams: [{ codec_type: 'audio', codec_name: 'mp3', sample_rate: '44100', channels: 2 }],
          }),
        ),
      ).toThrow(/exceeds maximum allowed/)
    })
  })

  describe('parseLoudnessOutput', () => {
    it('parses integrated LUFS from ebur128 stderr and falls back on silence', () => {
      expect(parseLoudnessOutput('  Summary:\n    Integrated loudness:\n      I:         -9.4 LUFS\n')).toBe(-9.4)
      expect(parseLoudnessOutput('I: -inf LUFS')).toBe(-14.0)
    })
  })

  describe('computePeaksFromPcm', () => {
    it('normalizes signed 16-bit PCM amplitudes to [0..1]', () => {
      const pcm = Buffer.alloc(8)
      pcm.writeInt16LE(1000, 0)
      pcm.writeInt16LE(-5000, 2)
      pcm.writeInt16LE(10_000, 4)
      pcm.writeInt16LE(2500, 6)

      const peaks = computePeaksFromPcm(pcm, 2)
      expect(peaks).toEqual([0.5, 1])
    })

    it('returns zeros for empty buffer', () => {
      expect(computePeaksFromPcm(Buffer.alloc(0), 4)).toEqual([0, 0, 0, 0])
    })
  })

  describe('isSupportedAudioBuffer', () => {
    it('recognizes MP3 ID3, FLAC, WAV, OGG, and M4A headers and rejects PNG', () => {
      expect(isSupportedAudioBuffer(Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00\x00\x00'))).toBe(true)
      expect(isSupportedAudioBuffer(Buffer.from('fLaC\x00\x00\x00\x22\x10\x00\x10\x00'))).toBe(true)
      expect(isSupportedAudioBuffer(Buffer.from('RIFF\x24\x00\x00\x00WAVE'))).toBe(true)
      expect(isSupportedAudioBuffer(Buffer.from('OggS\x00\x02\x00\x00\x00\x00\x00\x00'))).toBe(true)
      expect(isSupportedAudioBuffer(Buffer.from('\x00\x00\x00\x20ftypM4A '))).toBe(true)
      expect(isSupportedAudioBuffer(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toBe(
        false,
      )
    })
  })
})
