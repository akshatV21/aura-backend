import { Injectable } from '@nestjs/common'
import { BitrateSpec, HlsGeneratedFile, transcodeToHls } from './hls'
import { measureLoudness } from './loudness'
import { generateWaveformPeaks } from './peaks'
import { AudioProbeResult, probeAudio } from './probe'

@Injectable()
export class FfmpegService {
  probeAudio(filePath: string): Promise<AudioProbeResult> {
    return probeAudio(filePath)
  }

  measureLoudness(filePath: string): Promise<number> {
    return measureLoudness(filePath)
  }

  transcodeToHls(
    inputPath: string,
    outDir: string,
    bitrates: BitrateSpec[],
  ): Promise<{ masterRelativePath: string; files: HlsGeneratedFile[] }> {
    return transcodeToHls(inputPath, outDir, bitrates)
  }

  generateWaveformPeaks(filePath: string, bucketCount = 200): Promise<number[]> {
    return generateWaveformPeaks(filePath, bucketCount)
  }
}
