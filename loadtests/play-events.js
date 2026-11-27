import http from 'k6/http'
import { check, fail, sleep } from 'k6'

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080'
const TRACK_ID = __ENV.TRACK_ID || 'replace-with-ready-track-id'

export const options = {
  vus: Number(__ENV.VUS || 30),
  duration: __ENV.DURATION || '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<100'],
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
  const payload = JSON.stringify({
    trackId: TRACK_ID,
    msPlayed: 35000,
    reason: 'end',
  })

  const res = http.post(`${BASE_URL}/api/player/events`, payload, {
    headers: {
      Authorization: `Bearer ${data.token}`,
      'Content-Type': 'application/json',
    },
    tags: { endpoint: 'play_events' },
  })

  check(res, {
    'play event 202': r => r.status === 202,
    'play event success true': r => r.json('success') === true,
  })

  sleep(1.1)
}
