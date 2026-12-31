// The page half of the dashboard. It polls the reading, forwards it to burnweb.wasm, and copies the
// command the app exposes. Nothing is stored here and no request leaves this origin.
const POLL_MS = 5000
const STALE_MS = 90000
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
  const surface = env.surface ?? doc?.getElementById('surface') ?? null

  let win = null
  let booted = false
  let stopped = false
  let generation = 0
  let timer = null
  let lastGood = -1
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
      return !!win.message(kind, text)
    } catch {
      shutdown(STOPPED)
      return false
    }
  }

  async function read(path) {
    const res = await fetchFn(path, { cache: 'no-store', headers: { accept: 'application/json' } })
    if (!res || !res.ok) throw Error(`Reading ${path} failed`)
    return res.text()
  }

  /// The last reading is over 90 seconds old; say so once until a fresh one arrives.
  function markStale() {
    if (stopped || staleSent || lastGood < 0) return
    if (now() - lastGood < STALE_MS) return
    staleSent = true
    if (send(2)) setText(statusEl, 'Stale. The last reading is more than 90 seconds old.')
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
      lastGood = now()
      staleSent = false
      setText(alertEl, '')
      setText(statusEl, '')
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

  /// `burn_take_copy` in the click that pressed Copy, while the pending text is still there.
  function onCopy() {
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
          setText(alertEl, '')
        }
      },
      () => {
        if (send(4)) setText(alertEl, 'Copy blocked. Select the command and copy it.')
      },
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
        onStart({ ui }) { win = ui },
        onTeardown() { shutdown(STOPPED) },
      })
    } catch (error) {
      shutdown(`The dashboard could not start. ${error?.message ?? error}`)
      return
    }
    if (stopped) return
    if (typeof surface?.addEventListener === 'function') {
      surface.addEventListener('pointerup', onCopy)
      surface.addEventListener('click', onCopy)
    }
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
  module.exports = { createHost, isLiveHost, POLL_MS, STALE_MS }
}

if (typeof document !== 'undefined' && document.getElementById('surface')) {
  boot({
    document,
    location,
    navigator,
    surface: document.getElementById('surface'),
    fetch: (...args) => fetch(...args),
  }).catch(() => {})
}
