import { extractPlaylistAssets, rewriteMasterPlaylist, rewriteVariantPlaylist } from './hls-rewriter'

const SAMPLE_MASTER_M3U8 = [
  '#EXTM3U',
  '#EXT-X-VERSION:7',
  '#EXT-X-STREAM-INF:BANDWIDTH=64000,CODECS="mp4a.40.2"',
  '64k/index.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=128000,CODECS="mp4a.40.2"',
  '128k/index.m3u8',
].join('\n')

const SAMPLE_M3U8 = [
  '#EXTM3U',
  '#EXT-X-VERSION:7',
  '#EXT-X-TARGETDURATION:6',
  '#EXT-X-MEDIA-SEQUENCE:0',
  '#EXT-X-MAP:URI="init.mp4"',
  '#EXTINF:6.000000,',
  'seg_000.m4s',
  '#EXTINF:4.500000,',
  'seg_001.m4s',
  '#EXT-X-ENDLIST',
].join('\n')

describe('HLS playlist rewriter', () => {
  it('extracts init segment and media segment filenames without duplicates', () => {
    expect(extractPlaylistAssets(SAMPLE_M3U8)).toEqual(['init.mp4', 'seg_000.m4s', 'seg_001.m4s'])
  })

  it('rewrites init URI and segment lines with signed URLs while preserving HLS tags', () => {
    const map = new Map<string, string>([
      ['init.mp4', 'https://cdn.example/init.mp4?token=a'],
      ['seg_000.m4s', 'https://cdn.example/seg_000.m4s?token=b'],
      ['seg_001.m4s', 'https://cdn.example/seg_001.m4s?token=c'],
    ])

    const rewritten = rewriteVariantPlaylist(SAMPLE_M3U8, map)

    expect(rewritten).toContain('#EXT-X-MAP:URI="https://cdn.example/init.mp4?token=a"')
    expect(rewritten).toContain('https://cdn.example/seg_000.m4s?token=b')
    expect(rewritten).toContain('https://cdn.example/seg_001.m4s?token=c')
    expect(rewritten).toContain('#EXT-X-TARGETDURATION:6')
    expect(rewritten).toContain('#EXT-X-ENDLIST')
  })

  it('rewrites master playlist variant paths to query-parameter URLs while preserving tags', () => {
    const rewritten = rewriteMasterPlaylist(SAMPLE_MASTER_M3U8, 'trk_1')

    expect(rewritten).toContain('#EXTM3U')
    expect(rewritten).toContain('#EXT-X-STREAM-INF:BANDWIDTH=64000,CODECS="mp4a.40.2"')
    expect(rewritten).toContain('index.m3u8?trackId=trk_1&quality=64k')
    expect(rewritten).toContain('index.m3u8?trackId=trk_1&quality=128k')
  })
})
