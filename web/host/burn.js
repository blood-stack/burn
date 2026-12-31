// The page half of the dashboard. It polls the reading, forwards it to burnweb.wasm, and copies the
// command the app exposes. Nothing is stored here and no request leaves this origin.
const POLL_MS = 5000
const STALE_MS = 90000
const TIMEOUT_MS = 10000
const NOTE_MS = 2500
const API = '/api/state'
const DEMO = './demo.json'
const STOPPED = 'Rendering stopped. Reload to reconnect.'

/// Only the live server answers on loopback and the tailnet; every other origin is the public demo.
function isLiveHost(location) {
  const host = String(location?.hostname ?? '').toLowerCase()
  return host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '::1'
    || host.endsWith('.ts.net')
}

/// Wire one page to one runtime. Tests pass every dependency; the browser passes the real ones.
function createHost(env) {
  const doc = env.document
  const location = env.location ?? doc?.location
  const fetchFn = env.fetch
  const setTimer = env.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
  const clearTimer = env.clearTimer ?? (id => clearTimeout(id))
  const now = env.now ?? (() => Date.now())
  const alertEl = doc?.getElementById('alert') ?? null
  const statusEl = doc?.getElementById('status') ?? null

  let win = null
  let wake = null
  let booted = false
  let stopped = false
  let generation = 0
  let timer = null
  let reading = null
  let readingSince = 0
  let staleSent = false

  function setText(el, text) {
    if (!el) return
    el.textContent = text
    el.hidden = text === ''
  }

  function shutdown(message) {
    if (stopped) return
    stopped = true
    generation += 1
    if (timer !== null) {
      clearTimer(timer)
      timer = null
    }
    setText(alertEl, message)
  }

  function send(kind, text = '') {
    if (stopped || !win) return false
    if (win.dead) {
      shutdown(STOPPED)
      return false
    }
    try {
      const taken = !!win.message(kind, text)
      // `message` only changes the app; the page stays as it was until the next step.
      if (taken) wake()
      return taken
    } catch {
      shutdown(STOPPED)
      return false
    }
  }

  async function read(path) {
    const res = await fetchFn(path, {
      cache: 'no-store', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res || !res.ok) throw Error(`Reading ${path} failed`)
    return res.text()
  }

  /// Say once that the reading on screen has not changed for 90 seconds. Measured on this clock, so a
  /// phone whose time differs from the server's is not misled.
  function markStale() {
    if (staleSent || reading === null || now() - readingSince < STALE_MS) return
    staleSent = send(2)
  }

  function schedule() {
    if (stopped || timer !== null || doc?.hidden) return
    timer = setTimer(() => {
      timer = null
      poll()
    }, POLL_MS)
  }

  async function poll() {
    timer = null
    if (stopped || doc?.hidden) return
    const run = generation
    let text = null
    try {
      text = await read(API)
    } catch {
      if (run !== generation || stopped) return
      send(1)
      markStale()
      schedule()
      return
    }
    if (run !== generation || stopped) return
    if (send(0, text)) {
      const stamp = JSON.parse(text).generated_ts
      if (stamp !== reading) {
        reading = stamp
        readingSince = now()
      }
      // A state message clears the chip, so an unchanged old reading has to set it again.
      staleSent = false
      markStale()
    }
    schedule()
  }

  async function loadDemo() {
    try {
      const text = await read(DEMO)
      if (!stopped && !send(0, text)) setText(alertEl, 'The demo data could not be read.')
    } catch {
      shutdown('The demo data could not be loaded.')
    }
  }

  function onVisibility() {
    if (stopped) return
    if (doc?.hidden) {
      if (timer !== null) {
        clearTimer(timer)
        timer = null
      }
      return
    }
    poll()
  }

  /// Runs after every step, inside the click, tap or key press that caused it, which is when the
  /// browser allows a clipboard write.
  function onFrame(_frame, renderer) {
    if (doc?.documentElement) doc.documentElement.dataset.renderer = renderer
    if (stopped || !win || win.dead) return
    let text = ''
    try {
      text = win.takeCopy()
    } catch {
      shutdown(STOPPED)
      return
    }
    if (!text) return
    let write
    try {
      const clipboard = env.navigator?.clipboard
      if (!clipboard) throw Error('No clipboard')
      write = clipboard.writeText(text)
    } catch (error) {
      write = Promise.reject(error)
    }
    Promise.resolve(write).then(
      () => {
        if (send(3)) {
          setText(statusEl, 'Copied to clipboard.')
          setTimer(() => setText(statusEl, ''), NOTE_MS)
        }
      },
      () => { send(4) },
    )
  }

  async function start() {
    if (booted) return
    booted = true
    let startFn = env.start
    if (!startFn) {
      const runtime = await import('./host.js')
      startFn = runtime.start
    }
    try {
      await startFn({
        captureScroll: true,
        onStart({ ui, send: step }) { win = ui; wake = step },
        onFrame,
        onError(error) {
          shutdown(STOPPED)
          setText(alertEl, `${STOPPED} ${error?.message ?? error}`)
        },
        onTeardown() { shutdown(STOPPED) },
      })
    } catch (error) {
      shutdown(`The dashboard could not start. ${error?.message ?? error}`)
      return
    }
    if (stopped) return
    doc?.addEventListener?.('visibilitychange', onVisibility)
    if (isLiveHost(location)) await poll()
    else await loadDemo()
  }

  return {
    start,
    get closed() { return stopped },
  }
}

async function boot(env) {
  const font = env.document?.fonts
  if (font?.load) {
    await Promise.all(['400', '500', '600', '700'].map(w => font.load(`${w} 14px BloodInter`)))
      .catch(() => {})
  }
  const page = createHost(env)
  await page.start()
  return page
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createHost, isLiveHost, POLL_MS, STALE_MS, NOTE_MS }
}

if (typeof document !== 'undefined' && document.getElementById('surface')) {
  boot({
    document,
    location,
    navigator,
    fetch: (...args) => fetch(...args),
  }).catch(() => {})
}
