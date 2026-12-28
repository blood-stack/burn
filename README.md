<div align="center">

# 🔥 burn

**You already paid for the tokens. Stop letting them expire unburned.**

A single-binary terminal dashboard written in [Blood](https://github.com/anomalyco/blood) that tells you how much AI coding subscription quota is left, how hard you can burn it before reset, and which lane to point your agent at next.

`push 2.0x` means step on the gas. `1.5x fast` means ease off before reset.

*Pure Blood · Zero async runtime · Zero TUI framework · Incremental delta caches · Schema v3 JSON*

**Linux dashboard.** [Test the live app](docs/user/burn-testing.md) or review the [port plan](plans/burn.md).

</div>

---

## Why `burn`?

Most quota trackers tell you *what's left*. That's how paid tokens quietly expire on Sunday night — or disappear at 11 AM Tuesday.

**`burn`** measures **pace**:

- **Burn every lane worth burning.** Subscriptions with headroom sit at the top with a live multiplier (`push 2.0x` = double your current rate and still land cleanly at reset).
- **Catch runaways early.** Lanes burning too hot drop beneath a **`Back off`** divider before they throttle mid-sprint.
- **Feed scripts and agents, not just eyeballs.** `--json`, `--context`, `--for <harness>`, and `--model <role>` expose the exact same routing verdict with zero table overhead.
- **Never wait on the network to paint.** A background refresher fetches snapshots on its own clock while frames read incremental caches — no multi-second stalls, no full-history re-parses.

> **The lineage:** `ai-pace` (Python, ~5.7 s warm `--json`) → `quotarev` (Rust, ~43.5–51.4 ms warm `--json`) → **`burn`** (Blood, single binary, pure-Blood SQLite reader, offline goldens).

## Proof: the SQLite gate

The riskiest dependency is reading a 1 GB OpenCode database with a pre-alpha pure-Blood SQLite package and no bundled C. That gate passed on a private copy of the real database (73,227 rows, then deleted):

```text
PASS 32-day rows: 73227 rows, sqlite3 has 73227
PASS look-back rows: 269 rows, sqlite3 has 269
PASS updated rows: 271 rows, sqlite3 has 271
PASS LIKE rows: 284 rows, sqlite3 has 284
PASS full 32-day read p50 433 ms (limit 1500)
PASS open + look-back p50 12.2 ms with process start (limit 15)
PASS decode 73,000 rows, 11.8 MB: CPU p50 14.4 ms (limit 25)
```

Excerpt: the concurrent-reader and `quick_check` lines are cut for length. Full
output, method and the port rules it produced: [`docs/sqlite-gate.md`](docs/sqlite-gate.md).

## Quick start

Install Blood 0.0.25, Clang 19 or later, Python 3.11+, tzdata, curl and
`quota-axi`. Set `BLOOD_SRC` to a Blood compiler checkout with tag `v0.0.25`
if it lives outside `~/coding/blood/official/blood-code`.

```sh
scripts/build --install
burn --once --plain --wide
burn
```

The installer checks the compiled CLI against offline fixtures before copying
it to `~/.local/bin/burn`. Add that directory to PATH. On a terminal, `burn`
refreshes in place until Ctrl-C. Piped output prints one reading. A first run
builds caches in `~/.cache/burn`. No daemon or shell hook is installed.

Run `blood test core app golden` for unit and fixture tests. Run
`scripts/test-cli` after `scripts/build` to check all 19 CLI cases, cached
startup, resizing and Ctrl-C. See [manual checks](docs/smoke-tests.md).

## How it stays fast

```text
quota-axi (30 s)        curl catalog (6 h)        OpenCode SQLite        ~/.claude/projects
      │                        │                         │                        │
      ▼                        ▼                         ▼                        ▼
quota-snapshot.json      free-flash.json          usage-cache.bin        claude-usage-cache.json
      └───────────────┬────────┴─────────┬──────────────┘
                      ▼                  ▼
        burncore: build → State → render / JSON / context
```

- **OpenCode SQLite:** read-only incremental scans from `watermark_ms - 15m`, a 15 s reconcile pass for late row mutations, a 32-day rolling window and a 24 h all-time Kimi recount. Rows are prepared and stepped, never materialised as `RowSet`; the 32-day read is sorted in memory because SQL `ORDER BY` hits `ResourceLimit`.
- **One binary cache:** `usage-cache.bin` maps in with `Fs.mmap_ro_os` (14 ms CPU for 73k rows) and decodes without a string per row. A short read, bad magic or a different database path triggers a full rebuild.
- **Warm dashboard:** the watch loop loads the cache once, applies SQLite deltas in memory and writes the file at most every 60 s. Frames never wait on the network, SQLite or a write.
- **Stable repaint:** changed lines only, one `write` per frame inside a synchronized-update block, no `ESC[2J` except the first frame and after a resize, cursor hidden then restored.
- **Smooth transitions:** new lane percentages ease from old to new over 300 ms at 30 fps, and a slow step drops straight to the final frame. JSON and state files always hold real values.
- **Claude transcripts:** byte-offset tail reads; shrunk files reset to byte 0; unchanged directories skip re-parsing.
- **No Blood TLS in v1:** live quota comes from `quota-axi` on `PATH`, and the free-model catalog is fetched with a `curl` subprocess (8 s timeout, 6 h cache) off the frame path.

## Benchmark targets

`scripts/burn-bench` compares the installed binaries with the same quota payload and free Flash override. It reads the live usage database and uses temporary cache directories.

| Row | Measures | Pass |
| --- | --- | --- |
| A1 | `--json`, warm | ≤ `quotarev`; p50 ≤ 60 ms under load 6 |
| A2 | `--json`, usage cache removed before every run | ≤ `quotarev` |
| A3 | First real table in `--watch`, warm | ≤ `quotarev` |
| A4 | `--once --plain --wide`, warm | ≤ `quotarev`; p50 ≤ 50 ms under load 6 |
| A5 | 45 s of `--watch 1` in a PTY | CPU, terminal bytes and disk bytes each below `quotarev` |
| A6 | Same PTY recording | one clear, a synchronized-update pair on every frame |

## Architecture

- **`core/` (`burncore`):** pure, deterministic logic — types, the ordered schema-v3 JSON writer, display widths, Toronto DST and pacing math, raw-text `LIKE` usage reducers, the Kimi model bench, the free-flash guard, context blocks, wide and mobile renderers.
- **`app/` (`burn`):** CLI dispatch, `BURN_*` seams, cache locks and atomic writes, the quota refresher, terminal resize, PTY paint loop.
- **`golden/` (`burngolden`):** test-only helpers that read the recorded golden cases and report the first JSON difference.
- **`pkg/` (git-ignored, pinned):** vendored pure-Blood packages, `bsqlite` and `time` at `v0.0.25`.

## Tech stack and evidence

| Layer | Choice | Why | Evidence |
| --- | --- | --- | --- |
| Language | Blood `0.0.25`, pinned | single binary, no async runtime, no TUI framework | `workspace.blood`, `scripts/vendor` |
| SQLite | vendored `pkg/bsqlite`, no C library | reads the live database from pure Blood | `docs/sqlite-gate.md`, `gate/main.blood` |
| State | `~/.cache/burn`, one mmapped binary cache | warm rebuilds in ~14 ms CPU | `plans/burn.md`, `docs/sqlite-gate.md` |
| Network | `quota-axi` subprocess and `curl` for the catalog | keeps pre-alpha TLS out of the read path | `plans/burn.md` |
| Tests | Python-recorded goldens, offline, injected seams | byte parity with `ai-pace`, no live caches | `tests/golden/`, `golden/golden.blood` |

## Limits (v1)

- Built around one setup's lanes, model roles and `America/Toronto` time zone — hard-coded, not user-configurable yet.
- Needs `quota-axi` on `PATH` for live quota readings, and `curl` for the free-model catalog.
- Write and routing modes (`--apply`, `--revert`, `--route-opencode`, `--sync-if-due`, `--export-history`), `--history`, live self-reload and `--width` are cut; each exits 2 as an unknown flag.
- Linux only.

## Roadmap

The [install record](plans/live-install.md) lists the checks for this build.

- [x] Workspace scaffold, vendored packages, recorded goldens
- [x] SQLite gate on a database copy
- [x] Types, numeric helpers and stubs
- [x] Width table
- [x] Stage 1 — state: `pace`, `usage`, `quota`, `bench`, `build` (all 28 Python states)
- [x] Stage 2 — screens: `text`, `style`, `wrap`, `rows`, `bench-render`, `cards`, `wide` (all 952 frames)
- [x] Stage 3 — output: `context`, `dumps`, `tween`
- [x] Stage 4 — data: `args`, `paths`, `term`, `db`, `claude-parse`, `claude-cache`, `cache`, `snapshot`
- [x] Stage 5 — app: `paint`, `watch`, `main` (19 CLI cases, no flash)
- [x] `burn-bench` against `quotarev`, then install to `~/.local/bin/burn`

## License

MIT. See [`LICENSE`](LICENSE).
