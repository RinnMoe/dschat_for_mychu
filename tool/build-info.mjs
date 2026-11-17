import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const dist = resolve(root, 'dist')
const packageJson = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))

const runGit = (...args) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

const gitSha = runGit('rev-parse', 'HEAD') || 'unknown'
const status = runGit('status', '--porcelain')
const info = {
  name: packageJson.name,
  version: packageJson.version,
  gitSha,
  builtAt: new Date().toISOString(),
  dirty: status.length > 0,
  bridgeProtocol: 1,
  apiOrigin: process.env.__API_ORIGIN__ || 'https://api.deepseek.com',
}

mkdirSync(dist, { recursive: true })
writeFileSync(resolve(dist, 'build-info.json'), `${JSON.stringify(info, null, 2)}\n`)
console.log(`build-info.json: ${info.version} ${gitSha}${info.dirty ? ' (dirty)' : ''}`)
