# Web gate: blank page and a closed surface

**Status:** fixed on 2026-12-31. No released build was affected.

## Symptoms

1. The first browser build showed an empty page in both renderers.
2. WebGPU screenshots were black while the page reported `WebGPU`.
3. One run threw `Blood Wasm surface trapped and must be reopened`.
4. The fixture test failed although every value matched.

## Causes

1. `burn_message` changed the state, but the browser host draws only when `send()` runs.
2. Headless Chrome on this machine does not capture WebGPU canvases. A page that only clears a canvas to
   red is blank there too, and red in a visible window.
3. The host closes the surface when the GPU is lost. `burn.js` then called `message()` on it. The runtime
   uses the same error text for "closed" and "trapped". Destroying the GPU device before the data arrives
   reproduces it. What lost the GPU in the original run is not known.
4. `std.json.Value` equality tells `100` from `100.0`, and Blood writes floats as `100.0`.

## Fix

- `burn.js` calls `send()` after each message, checks for a closed surface and shows an alert.
- `web/fixtures/state.json` is stored in Blood's own number format.

## Verification

- `web/scripts/check` prints `PASS web`; `surface.wasm` is 1,052,943 bytes.
- Visible Chrome on the NVIDIA adapter draws the bars with WebGPU. With `navigator.gpu` removed, Canvas 2D draws them too.
- Destroying the GPU device before the data arrives shows the alert and throws nothing.
- 53,622 random steps over four seeds (clock jumps, resizes, pointer moves, messages) caused no Wasm trap.

## Recurrence

The rewritten `burn.js` from the `web-host` card stored each message without waking the renderer again, so the
page would have stayed blank. Its ten tests passed, because the fake runtime had no idea of "drawn". Review
caught it before release. The fake now counts drawn messages, and a test requires every message to be drawn.

## Follow-up

- Check WebGPU pixels in a visible window. A `WebGPU` label is not proof that anything was drawn.
- Done: `web/tests/host.mjs` covers GPU loss before and after the first reading.
