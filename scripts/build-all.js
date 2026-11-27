const { spawnSync } = require('node:child_process')

const nestCli = require.resolve('@nestjs/cli/bin/nest.js')
const apps = ['auth', 'catalog', 'library', 'media', 'player', 'activity', 'rt-gateway']

for (const app of apps) {
  console.log(`Building ${app}...`)
  const res = spawnSync(process.execPath, [nestCli, 'build', app], { stdio: 'inherit' })
  if (res.status !== 0) {
    process.exit(res.status ?? 1)
  }
}

console.log(`Built all ${apps.length} applications successfully.`)
