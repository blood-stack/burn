// The page half of the dashboard, against a fake server, clock, clipboard and runtime.
// Node only: no browser and no new dependency.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'

const require = createRequire(import.meta.url)
const host = require('../host/burn.js')

const doc_at = ts => DOC.replace('1798748972.0', ts)
const DOC = '{"schema":1,"demo":false,"generated_ts":1798748972.0,"updated":"15:29:32","lanes":[],"ranges":[]}'
const DEMO = '{"schema":1,"demo":true,"generated_ts":1798748972.0,"updated":"15:29:32","lanes":[],"ranges":[]}'

function makeClock() {
  let now = 0
  let next = 0
  const timers = new Map()
  return {
    now: () => now,
    setTimer(fn, ms) {
      const id = ++next
      timers.set(id, { at: now + ms, fn })
      return id
    },
    clearTimer(id) { timers.delete(id) },
    pending: () => timers.size,
    advance(ms) {
      now += ms
      for (const [id, timer] of [...timers]) {
        if (timer.at > now) continue
        timers.delete(id)
        timer.fn()
      }
    },
  }
}

function makeDoc({ hidden = false } = {}) {
  const nodes = new Map()
  const listeners = new Map()
  function node() {
    const own = new Map()
    return {
      hidden: true,
      textContent: '',
      addEventListener(type, fn) {
        const list = own.get(type) ?? []
        list.push(fn)
        own.set(type, list)
      },
      fire(type, event = {}) {
        for (const fn of [...(own.get(type) ?? [])]) fn({ type, preventDefault() {}, ...event })
      },
    }
  }
  const doc = {
    hidden,
    getElementById: id => nodes.get(id) ?? null,
    addEventListener(type, fn) {
      const list = listeners.get(type) ?? []
      list.push(fn)
      listeners.set(type, list)
    },
    fire(type) { for (const fn of [...(listeners.get(type) ?? [])]) fn({ type }) },
    node(id) {
      if (!nodes.has(id)) nodes.set(id, node())
      return nodes.get(id)
    },
  }
  doc.node('alert')
  doc.node('status')
  doc.node('surface')
  return doc
}

function makeRuntime({ loss = null } = {}) {
  const ui = {
    dead: false,
    calls: [],
    pending: '',
    takeCopies: 0,
    drawn: 0,
    message(kind, text = '') {
      if (ui.dead) throw Error('Blood Wasm surface trapped and must be reopened')
      ui.calls.push({ kind, text })
      return true
    },
    takeCopy() {
      ui.takeCopies += 1
      if (ui.dead) throw Error('Blood Wasm surface trapped and must be reopened')
      const text = ui.pending
      ui.pending = ''
      return text
    },
  }
  const runtime = {
    ui,
    options: null,
    async start(options) {
      runtime.options = options
      if (loss) throw loss
      // Like the real host: a message changes the app, but only `send` draws it.
      options.onStart?.({ ui, send: runtime.input })
      return () => {}
    },
    /// Any input, or a wake: step, draw, then report the frame in the same call.
    input() {
      ui.drawn = ui.calls.length
      runtime.options.onFrame?.({}, 'Canvas 2D')
    },
    lose() {
      ui.dead = true
      runtime.options.onTeardown?.()
    },
  }
  return runtime
}

function makeFetch(respond) {
  const paths = []
  const fetch = async (path, init) => {
    paths.push({ path, init })
    return respond(path)
  }
  return { paths, fetch }
}

function json(text) {
  return { ok: true, status: 200, text: async () => text }
}

async function boot({
  live = true,
  respond = async () => json(DOC),
  clipboard = null,
  loss = null,
} = {}) {
  const clock = makeClock()
  const doc = makeDoc()
  const runtime = makeRuntime({ loss })
  const fetched = makeFetch(respond)
  const navigator = clipboard ? { clipboard: { writeText: clipboard } } : {}
  const page = host.createHost({
    document: doc,
    location: { hostname: live ? '127.0.0.1' : 'bloodstack.dev' },
    navigator,
    fetch: fetched.fetch,
    start: runtime.start,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    now: clock.now,
  })
  await page.start()
  await settle()
  return { page, clock, doc, runtime, fetched }
}

test('the page carries the public metadata and both live regions', async () => {
  const html = await readFile(new URL('../host/index.html', import.meta.url), 'utf8')
  assert.match(html, /<title>burn<\/title>/)
  assert.match(html, /<meta name="description" content="[^"]+">/)
  assert.match(html, /<link rel="canonical" href="https:\/\/bloodstack\.dev\/burn\/">/)
  assert.match(html, /<meta name="theme-color" content="#[0-9a-f]{6}">/)
  assert.match(html, /<meta property="og:type" content="website">/)
  assert.match(html, /<meta property="og:title" content="[^"]+">/)
  assert.match(html, /<meta property="og:description" content="[^"]+">/)
  assert.match(html, /<meta property="og:url" content="https:\/\/bloodstack\.dev\/burn\/">/)
  assert.match(html, /<meta property="og:image" content="https:\/\/[^"]+">/)
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/)
  assert.match(html, /<meta name="twitter:title" content="[^"]+">/)
  assert.match(html, /<meta name="twitter:description" content="[^"]+">/)
  assert.match(html, /<meta name="twitter:image" content="https:\/\/[^"]+">/)
  assert.match(html, /role="status"/)
  assert.match(html, /role="alert"/)
})

test('polls /api/state now and every five seconds', async () => {
  const { clock, runtime, fetched } = await boot()
  assert.deepEqual(fetched.paths.map(p => p.path), ['/api/state'])
  assert.equal(fetched.paths[0].init.cache, 'no-store')
  assert.deepEqual(runtime.ui.calls, [{ kind: 0, text: DOC }])
  clock.advance(host.POLL_MS)
  await settle()
  assert.deepEqual(fetched.paths.map(p => p.path), ['/api/state', '/api/state'])
  assert.equal(runtime.ui.calls.length, 2)
})

test('a hidden tab stops polling and a visible tab reads at once', async () => {
  const { clock, doc, runtime, fetched } = await boot()
  doc.hidden = true
  doc.fire('visibilitychange')
  assert.equal(clock.pending(), 0)
  clock.advance(host.POLL_MS * 4)
  await settle()
  assert.equal(fetched.paths.length, 1)
  assert.equal(runtime.ui.calls.length, 1)

  doc.hidden = false
  doc.fire('visibilitychange')
  await settle()
  assert.equal(fetched.paths.length, 2)
  assert.equal(runtime.ui.calls.length, 2)
  clock.advance(host.POLL_MS)
  await settle()
  assert.equal(fetched.paths.length, 3)
})

test('a failed reading is offline and the next good one recovers', async () => {
  let fail = false
  const { clock, runtime } = await boot({
    respond: async () => { if (fail) throw Error('network down'); return json(DOC) },
  })
  fail = true
  clock.advance(host.POLL_MS)
  await settle()
  assert.deepEqual(runtime.ui.calls.map(c => c.kind), [0, 1])
  assert.equal(runtime.ui.calls.at(-1).text, '')

  fail = false
  clock.advance(host.POLL_MS)
  await settle()
  assert.deepEqual(runtime.ui.calls.map(c => c.kind), [0, 1, 0])
  assert.equal(runtime.ui.calls.at(-1).text, DOC)
})

test('a reading older than 90 seconds goes stale once', async () => {
  let fail = false
  const { clock, runtime } = await boot({
    respond: async () => { if (fail) throw Error('network down'); return json(DOC) },
  })
  fail = true
  clock.advance(host.STALE_MS + host.POLL_MS)
  await settle()
  assert.deepEqual(runtime.ui.calls.map(c => c.kind), [0, 1, 2])

  const stale = runtime.ui.calls.filter(c => c.kind === 2).length
  clock.advance(host.POLL_MS)
  await settle()
  assert.equal(runtime.ui.calls.filter(c => c.kind === 2).length, stale)
  assert.equal(runtime.ui.calls.at(-1).kind, 1)

  fail = false
  clock.advance(host.POLL_MS)
  await settle()
  // The same old reading comes back: the server is up, but its data is still stale.
  assert.deepEqual(runtime.ui.calls.map(c => c.kind), [0, 1, 2, 1, 0, 2])
})

test('copy takes the pending command in the same click and reports success', async () => {
  let written = null
  const clipboard = async text => { written = text }
  const { clock, doc, runtime } = await boot({ clipboard })
  runtime.ui.pending = 'claude --model sonnet'
  runtime.input()
  assert.equal(written, 'claude --model sonnet', 'written inside the gesture')
  await settle()
  assert.equal(runtime.ui.calls.at(-1).kind, 3)
  assert.equal(doc.getElementById('status').textContent, 'Copied to clipboard.')
  assert.equal(doc.getElementById('status').hidden, false)

  runtime.input()
  await settle()
  clock.advance(host.NOTE_MS)
  assert.equal(doc.getElementById('status').hidden, true)
  assert.equal(runtime.ui.calls.filter(c => c.kind === 3).length, 1)
})

test('a refused clipboard reports copy failure without losing the reading', async () => {
  const clipboard = async () => { throw Error('NotAllowedError') }
  const { doc, runtime } = await boot({ clipboard })
  runtime.ui.pending = 'opencode --model GO_FLASH'
  runtime.input()
  await settle()
  assert.equal(runtime.ui.calls.at(-1).kind, 4)
  // The app shows the sentence itself, so the page must not cover the header with a second one.
  assert.equal(doc.getElementById('alert').hidden, true)
  assert.deepEqual(runtime.ui.calls[0], { kind: 0, text: DOC })
})

test('the demo loads demo.json once and never asks for /api/state', async () => {
  const { clock, runtime, fetched } = await boot({
    live: false,
    respond: async path => json(path === './demo.json' ? DEMO : DOC),
  })
  assert.deepEqual(fetched.paths.map(p => p.path), ['./demo.json'])
  assert.deepEqual(runtime.ui.calls, [{ kind: 0, text: DEMO }])
  assert.equal(clock.pending(), 0)
  clock.advance(host.POLL_MS * 3)
  await settle()
  assert.equal(fetched.paths.length, 1)
  assert.equal(runtime.ui.calls.length, 1)
})

test('a GPU loss before the first reading shows the alert and calls nothing', async () => {
  const { doc, runtime, fetched, page } = await boot({ loss: Error('WebGPU device lost') })
  const alert = doc.getElementById('alert')
  assert.equal(page.closed, true)
  assert.equal(alert.hidden, false)
  assert.match(alert.textContent, /could not start/)
  assert.equal(fetched.paths.length, 0)
  assert.equal(runtime.ui.calls.length, 0)
})

test('a GPU loss after the first reading stops every later call', async () => {
  const { clock, doc, runtime, fetched, page } = await boot()
  assert.equal(runtime.ui.calls.length, 1)
  runtime.lose()
  assert.equal(page.closed, true)
  const alert = doc.getElementById('alert')
  assert.equal(alert.hidden, false)
  assert.match(alert.textContent, /Rendering stopped/)

  clock.advance(host.POLL_MS * 4)
  await settle()
  assert.equal(fetched.paths.length, 1)
  assert.equal(runtime.ui.calls.length, 1)
  assert.equal(clock.pending(), 0)

  const taken = runtime.ui.takeCopies
  runtime.ui.pending = 'agy'
  runtime.input()
  await settle()
  assert.equal(runtime.ui.takeCopies, taken)
})

test('every message is drawn, not only stored', async () => {
  let fail = false
  const { clock, runtime } = await boot({
    clipboard: async () => {},
    respond: async () => { if (fail) throw Error('network down'); return json(DOC) },
  })
  assert.equal(runtime.ui.drawn, 1)
  fail = true
  clock.advance(host.STALE_MS + host.POLL_MS)
  await settle()
  assert.equal(runtime.ui.drawn, runtime.ui.calls.length)
  runtime.ui.pending = 'agy'
  runtime.input()
  await settle()
  assert.equal(runtime.ui.calls.at(-1).kind, 3)
  assert.equal(runtime.ui.drawn, runtime.ui.calls.length)
})

test('a server that repeats one old reading is stale until a newer one arrives', async () => {
  let ts = '100.0'
  const { clock, runtime } = await boot({ respond: async () => json(doc_at(ts)) })
  for (let i = 0; i < host.STALE_MS / host.POLL_MS; i++) { clock.advance(host.POLL_MS); await settle() }
  assert.equal(runtime.ui.calls.at(-1).kind, 2)
  ts = '200.0'
  clock.advance(host.POLL_MS)
  await settle()
  assert.equal(runtime.ui.calls.at(-1).kind, 0)
})

test('every request carries a timeout, so a hung server becomes offline', async () => {
  const { fetched } = await boot()
  assert.ok(fetched.paths[0].init.signal instanceof AbortSignal)
})

test('a runtime error after start is shown with its message', async () => {
  const { doc, runtime, page } = await boot()
  runtime.options.onError(Error('device lost'))
  assert.equal(page.closed, true)
  assert.match(doc.getElementById('alert').textContent, /device lost/)
})
