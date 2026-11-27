import http from 'k6/http'
import { check, fail, sleep } from 'k6'

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080'
const TRACK_ID = __ENV.TRACK_ID || 'replace-with-ready-track-id'
const QUALITY = __ENV.QUALITY || '128k'

export const options = {
  vus: Number(__ENV.VUS || 20),
  duration: __ENV.DURATION || '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<150'],
  },
}

export function setup() {
  if (__ENV.AUTH_TOKEN) {
    return { token: __ENV.AUTH_TOKEN }
  }

  const username = __ENV.USERNAME
  const password = __ENV.PASSWORD
  if (!username || !password) {
    fail('Provide either AUTH_TOKEN or both USERNAME and PASSWORD environment variables.')
  }

  const loginRes = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ username, password }),
    { headers: { 'Content-Type': 'application/json' } },
  )

  const ok = check(loginRes, {
    'login status 200': r => r.status === 200,
    'login returns accessToken': r => Boolean(r.json('data.tokens.accessToken')),
  })
  if (!ok) {
    fail(`Login failed (${loginRes.status}): ${loginRes.body}`)
  }

  return { token: loginRes.json('data.tokens.accessToken') }
}

export default function (data) {
  const headers = { Authorization: `Bearer ${data.token}` }
  const encodedTrackId = encodeURIComponent(TRACK_ID)
  const encodedQuality = encodeURIComponent(QUALITY)

  const infoRes = http.get(`${BASE_URL}/api/player/stream?trackId=${encodedTrackId}`, {
    headers,
    tags: { endpoint: 'stream_info' },
  })
  check(infoRes, {
    'stream info 200': r => r.status === 200,
    'stream info has masterUrl': r => Boolean(r.json('data.stream.masterUrl')),
  })

  const masterRes = http.get(`${BASE_URL}/api/player/stream/master.m3u8?trackId=${encodedTrackId}`, {
    headers,
    tags: { endpoint: 'master_m3u8' },
  })
  check(masterRes, {
    'master.m3u8 200': r => r.status === 200,
    'master.m3u8 has #EXTM3U': r => typeof r.body === 'string' && r.body.includes('#EXTM3U'),
  })

  const variantRes = http.get(
    `${BASE_URL}/api/player/stream/index.m3u8?trackId=${encodedTrackId}&quality=${encodedQuality}`,
    {
      headers,
      tags: { endpoint: 'variant_m3u8' },
    },
  )
  check(variantRes, {
    'variant index.m3u8 200': r => r.status === 200,
    'variant index.m3u8 has #EXTM3U': r => typeof r.body === 'string' && r.body.includes('#EXTM3U'),
    'variant index.m3u8 rewrites signed segment URLs': r =>
      typeof r.body === 'string' && r.body.includes('https://'),
  })

  sleep(0.5)
}
