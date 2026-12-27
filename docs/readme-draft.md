<div align="center">

# 🔥 burn

**You already paid for the tokens. Stop letting them expire unburned.**

A blistering, single-binary terminal dashboard written in [Blood](https://github.com/anomalyco/blood) that tells you how much AI coding subscription quota is left, how hard you can burn it before reset, and which lane to point your agent at next.

`push 2.0x` means step on the gas. `1.5x fast` means ease off before reset.

*Pure Blood · Zero async runtime · Zero TUI framework · Incremental delta caches · Schema v3 JSON*

</div>

---

## Why `burn`?

Most quota trackers tell you *what's left*. That's how paid tokens quietly expire on Sunday night—or disappear at 11 AM Tuesday.

**`burn`** measures **pace**:

- **Burn every lane worth burning.** Subscriptions with headroom sit at the top with a live multiplier (`push 2.0x` = double your current rate and still land cleanly at reset).
- **Catch runaways early.** Lanes burning too hot drop beneath a **`Back off`** divider before they throttle mid-sprint.
- **Feed scripts and agents, not just eyeballs.** `--json`, `--context`, `--for <harness>`, and `--model <role>` expose the exact same routing verdict with zero table overhead.
- **Never wait on the network to paint.** A background refresher fetches snapshots on its own clock while frames read tiny incremental caches—no multi-second stalls, no full-history re-parses.

> **The lineage:** `ai-pace` (Python, ~5.7 s warm `--json`) → `quotarev` (Rust, ~43.5–51.4 ms warm `--json`) → **`burn`** (Blood, single static binary, pure-Blood SQLite reader, capability-gated offline tests).

![burn dashboard preview rendered from committed test fixtures](docs/screenshots/dashboard.png)

*Rendered from committed golden fixtures, never live usage.*

---

## Quick start

```sh
burn                     # live 1 s dashboard on a terminal
burn --once              # paint one frame and exit
burn --details           # every window with absolute reset times (America/Toronto)
burn --plain             # ASCII, zero colour (also honours NO_COLOR)
burn --json              # machine-readable state (schema v3)
burn --context           # compact routing block for agent prompts
burn --for opencode      # harness-specific routing prompt
burn --model editor      # single model pick for a role
```

Narrow terminal? `burn` re-reads `TIOCGWINSZ` every frame and switches cleanly between wide tables (≥ 100 columns) and phone-width cards (< 100 columns). Run `burn --help` for the full exact-flag surface (no argparse prefix guessing).

---

## How it stays fast

```text
quota-axi (every 30 s)        OpenCode SQLite + Claude JSONL
         │                          │ delta rows / byte offsets only
         ▼                          ▼
  quota-snapshot.json         usage-cache.json + claude-usage-cache.json
         └──────────┬───────────────┘
                    ▼
          burncore.build()  ──►  table / mobile / JSON / context
```

- **OpenCode SQLite:** read-only incremental scans from `watermark_ms - 15m`, 15 s reconcile pass for late row mutations, 32-day rolling window, 24 h all-time Kimi recount.
- **Claude transcripts:** byte-offset tail reads; shrunk files cleanly reset to byte `0`; unchanged directories skip re-parsing.
- **Atomic snapshots:** every cache file replaces via `.tmp` + rename so readers never stall on partial writes.
- **Zero unaudited TLS in v1:** live quota comes from `quota-axi` on `PATH` (not provider APIs), and `burn` keeps its OpenCode catalog reader cache-only behind an injectable fetcher seam instead of dragging in pre-alpha TLS.

---

## Benchmarks

Benchmarked with `scripts/burn-bench` (`hyperfine --warmup 1 --runs 10`, state isolated to `~/.cache/burn`):

| Check | Budget | `burn` (Blood) | `quotarev` (Rust)* | `ai-pace` (Python)** |
| --- | ---: | ---: | ---: | ---: |
| `--json`, warm cache (A1) | ≤ 60 ms | *TBD* | 43.5 ms (idle) / 51.4 ms (busy) | 5.68 s |
| `--json`, usage cache removed (A2) | ≤ 600 ms | *TBD* | 44.2 ms (idle) / 55.6 ms (busy) | 5.43 s |
| Full table, warm cache (A4) | ≤ 50 ms | *TBD* | 44.8 ms (idle) / 54.6 ms (busy) | 5.34 s |
| First `--watch` frame, cold (A3) | ≤ 100 ms | *TBD* | 1.0 ms (idle) / 2.0 ms (busy) | n/a |
| Sustained `--watch 1 --debug` 3 s (A4F) | ≥ 3 frames | *TBD* | 3 frames | n/a |

*\*Recorded 2026-12-23 on a 12-core Linux desktop (busy desktop run vs. load 2.68 post-mirror run). \*\*Python times include its live quota fetch; `quotarev` and `burn` serve from a snapshot up to 60 s old.*

---

## Build & test

Requires Linux, the pinned Blood toolchain (`toolchain: "0.0.22"` in `workspace.blood`), and `quota-axi` on `PATH` for live readings. Tests need zero network, zero Python, and zero live caches.

```sh
git clone [https://github.com/Kevin-Mok/burn](https://github.com/Kevin-Mok/burn)
cd burn
blood pkg lock
scripts/check core/types_tests.blood 28   # example card gate
blood build app -o ~/.local/bin/burn      # replace with repo build script once wired
```

All test suites run against committed golden fixtures recorded from `ai-pace` (`BASELINE.json`) inside Blood temp directories via `BURN_*` environment seams (`BURN_HOME`, `BURN_STATE_DIR`, `BURN_OPENCODE_DB`, `BURN_CLAUDE_PROJECTS`, `BURN_QUOTA_FILE`).

---

## Architecture

- **`core/` (`burncore`):** pure, deterministic logic—types, ordered schema-v3 JSON writer, `width_table.bin` display widths, Toronto DST & pacing math, raw-text `LIKE` usage reducers, Kimi model bench, `free_flash_guard`, context blocks, wide & mobile renderers.
- **`app/` (`burn`):** CLI dispatch, `BURN_*` seams, cache locks & atomic writes, `quota-axi` background refresher, terminal resize, alt-screen watch loop.
- **`pkg/` (git-ignored, locked):** vendored pure-Blood packages (starting with `pkg/bsqlite` — no C SQLite required if Card 1 clears its live-DB gate).
- **`native/` (`burnnative`):** *omitted in v1*; introduced only if a POSIX syscall or `bsqlite` gate fails verification.

---

## Limitations (v1)

- Built around one setup's lanes, model roles, and `America/Toronto` time zone—hard-coded in source, not user-configurable yet.
- Requires `quota-axi` on `PATH` for live quota readings (does not call provider quota APIs directly).
- OpenCode catalog fetch for `free_flash_guard` is cache-only in v1 (no `pkg/http` / pre-alpha `pkg/tls`).
- Write/routing flags (`--apply`, `--revert`, `--route-opencode`, `--sync-if-due`, `--export-history`) and live self-reload are intentionally cut from v1.
- Linux-only.

## License

MIT. See `LICENSE`.
