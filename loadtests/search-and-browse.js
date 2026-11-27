import http from 'k6/http'
import { check, fail, sleep } from 'k6'

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080'
const QUERIES = (__ENV.QUERIES || 'love,night,synth,chill,bass').split(',').map(q => q.trim())

export const options = {
  vus: Number(__ENV.VUS || 20),
  duration: __ENV.DURATION || '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<200'],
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
  const q = QUERIES[Math.floor(Math.random() * QUERIES.length)] || 'music'

  const searchRes = http.get(`${BASE_URL}/api/search?q=${encodeURIComponent(q)}&limit=10`, {
    headers,
    tags: { endpoint: 'search' },
  })
  check(searchRes, {
    'search status 200': r => r.status === 200,
    'search success true': r => r.json('success') === true,
  })

  const browseRes = http.get(`${BASE_URL}/api/browse/new-releases?limit=20`, {
    headers,
    tags: { endpoint: 'new_releases' },
  })
  check(browseRes, {
    'new-releases status 200': r => r.status === 200,
    'new-releases success true': r => r.json('success') === true,
  })

  const chartsRes = http.get(`${BASE_URL}/api/charts/trending?limit=20`, {
    headers,
    tags: { endpoint: 'trending_charts' },
  })
  check(chartsRes, {
    'trending status 200': r => r.status === 200,
    'trending success true': r => r.json('success') === true,
  })

  sleep(0.5)
}
