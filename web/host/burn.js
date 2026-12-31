import { start } from './host.js'

const alertBox = document.getElementById('alert')
let win, wake, closed = false

// The runtime closes the surface when the GPU is lost; any later call on it throws.
function fail(error) {
  closed = true
  alertBox.textContent = String(error?.message ?? error)
  alertBox.hidden = false
}

try {
  await Promise.all(['400', '500', '600', '700'].map(w => document.fonts.load(`${w} 14px BloodInter`))).catch(() => {})
  await start({
    captureScroll: true,
    onStart({ ui, send }) { win = ui; wake = send },
    onFrame(frame, renderer) { document.documentElement.dataset.renderer = renderer },
    onError: fail,
    onTeardown() { closed = true },
  })
  const text = await (await fetch('./demo.json')).text()
  if (!closed) { win.message(0, text); wake() }
} catch (error) { fail(error) }
