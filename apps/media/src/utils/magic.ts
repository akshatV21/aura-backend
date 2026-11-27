export function isSupportedAudioBuffer(buffer: Buffer): boolean {
  if (buffer.length < 12) return false

  // MP3 with ID3v2 header
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) return true

  // Raw MPEG / ADTS AAC frame sync (0xFF followed by 0xE0 mask)
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) return true

  // WAV: RIFF....WAVE
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE') return true

  // FLAC: fLaC
  if (buffer.toString('ascii', 0, 4) === 'fLaC') return true

  // Ogg (Vorbis / Opus): OggS
  if (buffer.toString('ascii', 0, 4) === 'OggS') return true

  // MP4 / M4A / AAC container: ....ftyp
  if (buffer.toString('ascii', 4, 8) === 'ftyp') return true

  // WebM / Matroska (Opus/Vorbis): 1A 45 DF A3
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return true

  // AIFF: FORM....AIFF
  if (buffer.toString('ascii', 0, 4) === 'FORM' && buffer.toString('ascii', 8, 12) === 'AIFF') return true

  return false
}
