import { spawn } from 'node:child_process'

const DEFAULT_TIMEOUT_MS = 300_000

export interface CommandResult {
  stdout: string
  stderr: string
}

export function runCommand(bin: string, args: string[], options: { timeoutMs?: number } = {}): Promise<CommandResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS

  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    const stdoutChunks: Buffer[] = []
    const stderrChunks: Buffer[] = []
    let timedOut = false

    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, timeoutMs)

    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk))

    child.on('error', err => {
      clearTimeout(timer)
      reject(new Error(`Failed to execute '${bin}': ${err.message}`))
    })

    child.on('close', code => {
      clearTimeout(timer)
      const stdout = Buffer.concat(stdoutChunks).toString('utf8')
      const stderr = Buffer.concat(stderrChunks).toString('utf8')

      if (timedOut) {
        reject(new Error(`Command '${bin}' timed out after ${timeoutMs}ms`))
        return
      }

      if (code !== 0) {
        const tail = stderr.slice(-500).trim()
        reject(new Error(`Command '${bin}' exited with code ${code ?? -1}: ${tail}`))
        return
      }

      resolve({ stdout, stderr })
    })
  })
}

export function runCommandBuffer(bin: string, args: string[], options: { timeoutMs?: number } = {}): Promise<Buffer> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS

  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    const stdoutChunks: Buffer[] = []
    const stderrChunks: Buffer[] = []
    let timedOut = false

    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, timeoutMs)

    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk))

    child.on('error', err => {
      clearTimeout(timer)
      reject(new Error(`Failed to execute '${bin}': ${err.message}`))
    })

    child.on('close', code => {
      clearTimeout(timer)
      const stderr = Buffer.concat(stderrChunks).toString('utf8')

      if (timedOut) {
        reject(new Error(`Command '${bin}' timed out after ${timeoutMs}ms`))
        return
      }

      if (code !== 0) {
        const tail = stderr.slice(-500).trim()
        reject(new Error(`Command '${bin}' exited with code ${code ?? -1}: ${tail}`))
        return
      }

      resolve(Buffer.concat(stdoutChunks))
    })
  })
}
