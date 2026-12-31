// Copy the built demo into the bloodstack site, or check that the live site matches it.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

const usage = 'usage: node web/scripts/publish.mjs [--verify]   (run web/scripts/build first)'
let values
try {
  ({ values } = parseArgs({ options: { verify: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }))
} catch (error) { console.error(`${error.message}\n${usage}`); process.exit(2) }
if (values.help) { console.log(usage); process.exit(0) }

const repo = join(import.meta.dirname, '../..')
const dist = join(repo, 'web/dist')
const site = join(repo, '../bloodstack')
const path = 'plans/prototype/burn'
const root = 'https://bloodstack.dev/burn'
const files = [...readdirSync(dist), 'social-preview.png']
const source = name => readFileSync(name === 'social-preview.png' ? join(repo, 'assets/web-preview.png') : join(dist, name))

// The demo is public, so it may only ever hold the invented fixture.
const demo = source('demo.json').toString()
assert.equal(demo, readFileSync(join(repo, 'web/fixtures/state.json'), 'utf8'), 'demo.json is not the invented fixture')
assert.equal(JSON.parse(demo).demo, true, 'demo.json must be marked as demo data')
assert.doesNotMatch(demo, /@|\/home\/|accountKeys/, 'demo.json holds private data')

if (values.verify) {
  const entry = await fetch(root, { redirect: 'manual' })
  assert.equal(new URL(entry.headers.get('location'), root).href, `${root}/`)
  await Promise.all(files.map(async name => {
    const response = await fetch(`${root}/${name === 'index.html' ? '' : name}`)
    assert.equal(response.status, 200, name)
    if (name === 'surface.wasm') assert.match(response.headers.get('content-type'), /^application\/wasm/)
    assert.ok(Buffer.from(await response.arrayBuffer()).equals(source(name)), `${name} differs`)
  }))
  console.log(`✅ ${root} matches all ${files.length} files`)
} else {
  const pending = execFileSync('git', ['-C', site, 'status', '--porcelain', '--', path], { encoding: 'utf8' })
  assert.equal(pending, '', `Review the pending changes in ${path} first`)
  mkdirSync(join(site, path), { recursive: true })
  for (const name of files) writeFileSync(join(site, path, name), source(name))
  console.log(`📦 ${files.length} files copied to ${join(site, path)}`)
}
