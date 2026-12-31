"""Stage PoraUI's browser runtime, this app's page and the licences beside surface.wasm."""
import shutil
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parents[1]
PORA = WEB / ".ref/poraui/bindings/blood"
UI = WEB / ".ref/blood/pkg/ui"
sys.dont_write_bytecode = True
sys.path.insert(0, str(PORA / "scripts"))
from wasm_render import replace  # noqa: E402
from wasm_runtime import stage_runtime  # noqa: E402


def add_bridge(src):
    """Add `message` and `takeCopy` beside the runtime's own window methods."""
    return replace(
        src,
        "    invalidateFrame() { lastFrameSeq = -1; lastFrameObj = null },",
        """    invalidateFrame() { lastFrameSeq = -1; lastFrameObj = null },
    message(kind, text = '') {
      const payload = encoder.encode(text)
      return guard(() => {
        ensurePlane(planes.input, Math.max(payload.length, 1))
        new Uint8Array(e.memory.buffer, planes.input.ptr, payload.length).set(payload)
        const ok = !!callExport(() => e.burn_message(handle, kind, planes.input.ptr, payload.length))
        if (ok) { lastFrameSeq = -1; lastFrameObj = null }
        return ok
      })
    },
    takeCopy() {
      return guard(() => {
        ensurePlane(planes.input, 1024)
        const { ptr } = planes.input
        const n = callExport(() => e.burn_take_copy(handle, ptr, 1024)) >>> 0
        return decoder.decode(new Uint8Array(e.memory.buffer, ptr, n))
      })
    },""",
    )


out = Path(sys.argv[1]).resolve()
stage_runtime(
    out,
    ui_web_dir=UI / "web",
    ui_dir=UI,
    default_font="BloodInter,system-ui,sans-serif",
    window_plugin=add_bridge,
)
for file in (WEB / "host").iterdir():
    shutil.copyfile(file, out / file.name)
shutil.copyfile(WEB / "fixtures/state.json", out / "demo.json")
inter = PORA / "assets/inter"
shutil.copyfile(inter / "inter-latin.woff2", out / "inter-latin.woff2")
shutil.copyfile(inter / "OFL.txt", out / "INTER-OFL.txt")
