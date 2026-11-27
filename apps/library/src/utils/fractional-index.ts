const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'
const BASE = ALPHABET.length

function validateKey(key: string): void {
  if (!key || key.endsWith('0')) {
    throw new Error(`Invalid fractional index key '${key}'.`)
  }
  for (const ch of key) {
    if (!ALPHABET.includes(ch)) {
      throw new Error(`Unsupported character '${ch}' in fractional index key '${key}'.`)
    }
  }
}

function midpoint(a: string, b: string | null): string {
  if (b !== null && a >= b) {
    throw new Error(`Invalid order bounds: '${a}' must be strictly less than '${b}'.`)
  }

  let res = ''
  let i = 0

  while (true) {
    const dA = i < a.length ? ALPHABET.indexOf(a[i]) : 0
    const dB = b === null ? BASE : i < b.length ? ALPHABET.indexOf(b[i]) : 0

    if (dA === dB) {
      res += ALPHABET[dA]
      i++
      continue
    }

    if (dB - dA > 1) {
      const mid = Math.floor((dA + dB) / 2)
      return res + ALPHABET[mid]
    }

    res += ALPHABET[dA]
    return res + midpoint(a.slice(i + 1), null)
  }
}

export function generateKeyBetween(a: string | null, b: string | null): string {
  if (a !== null) validateKey(a)
  if (b !== null) validateKey(b)
  if (a !== null && b !== null && a >= b) {
    throw new Error(`Invalid order bounds: '${a}' must be strictly less than '${b}'.`)
  }
  return midpoint(a ?? '', b)
}

export function generateNKeysBetween(a: string | null, b: string | null, count: number): string[] {
  if (count <= 0) return []
  if (count === 1) return [generateKeyBetween(a, b)]

  if (b === null) {
    const keys: string[] = []
    let prev = a
    for (let i = 0; i < count; i++) {
      prev = generateKeyBetween(prev, null)
      keys.push(prev)
    }
    return keys
  }

  const midIndex = Math.floor(count / 2)
  const mid = generateKeyBetween(a, b)
  const left = generateNKeysBetween(a, mid, midIndex)
  const right = generateNKeysBetween(mid, b, count - midIndex - 1)
  return [...left, mid, ...right]
}
