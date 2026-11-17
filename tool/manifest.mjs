import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const dist = resolve(root, 'dist')
const excluded = new Set(['manifest.json', 'SHA256SUMS'])

const walk = (directory) => {
  const rows = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      rows.push(...walk(path))
    } else if (entry.isFile()) {
      rows.push(path)
    }
  }
  return rows
}

const files = {}
for (const path of walk(dist).sort()) {
  const name = relative(dist, path).split('\\').join('/')
  if (excluded.has(name)) continue
  const bytes = readFileSync(path)
  files[name] = {
    bytes: statSync(path).size,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  }
}

mkdirSync(dist, { recursive: true })
writeFileSync(resolve(dist, 'manifest.json'), `${JSON.stringify({ files }, null, 2)}\n`)
const manifestHash = createHash('sha256')
  .update(readFileSync(resolve(dist, 'manifest.json')))
  .digest('hex')
writeFileSync(resolve(dist, 'SHA256SUMS'), `${manifestHash}  manifest.json\n`)
console.log(`manifest.json: ${Object.keys(files).length} files; SHA256SUMS=${manifestHash}`)
